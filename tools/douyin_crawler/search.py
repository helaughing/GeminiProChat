import asyncio
import re
from typing import Dict, List, Set, Tuple

from playwright.async_api import Page
from tenacity import retry, stop_after_attempt, wait_random

from .utils import logger, arand_sleep


SEARCH_URL_TMPL = "https://www.douyin.com/search/%s?type=user"


def extract_user_links_from_html(html: str) -> List[str]:
    # Collect user URLs like /user/xxxxx or https://www.douyin.com/user/xxxxx
    hrefs = re.findall(r"href=\"(https?://www\\.douyin\\.com/user/[^\"#]+)\"", html)
    hrefs += re.findall(r"href=\"(/user/[^\"#]+)\"", html)
    # Also links with sec_uid param
    hrefs += re.findall(r"href=\"(https?://www\\.douyin\\.com/\?sec_uid=[^\"#]+)\"", html)
    hrefs += re.findall(r"href=\"(/\?sec_uid=[^\"#]+)\"", html)
    # Normalize to absolute
    res: Set[str] = set()
    for h in hrefs:
        if h.startswith("http"):
            res.add(h)
        else:
            res.add("https://www.douyin.com" + h)
    return list(res)


@retry(stop=stop_after_attempt(3), wait=wait_random(min=0.8, max=2.0))
async def collect_candidates_for_keyword(page: Page, kw: str, max_scroll: int = 10) -> List[str]:
    from urllib.parse import quote
    url = SEARCH_URL_TMPL % quote(kw)
    await page.goto(url)
    await page.wait_for_load_state("domcontentloaded")
    logger.info(f"Opened search page for keyword: {kw}")

    last_count = 0
    for i in range(max_scroll):
        await arand_sleep(0.2, 0.8)
        await page.mouse.wheel(0, 3000)
        await arand_sleep(0.2, 0.8)
        html = await page.content()
        links = extract_user_links_from_html(html)
        if len(links) > last_count:
            last_count = len(links)
        else:
            # Try one more scroll if stuck
            await page.mouse.wheel(0, 3000)
        if i >= 2 and len(links) >= last_count:
            # Heuristic early stop
            pass
    html = await page.content()
    links = extract_user_links_from_html(html)
    logger.info(f"Keyword {kw} found {len(links)} candidate links")
    return links


async def collect_candidates(page: Page, keywords: List[str], max_users: int = 2000) -> List[str]:
    seen: Set[str] = set()
    out: List[str] = []
    for kw in keywords:
        try:
            links = await collect_candidates_for_keyword(page, kw)
        except Exception as e:
            logger.warning(f"Search failed for {kw}: {e}")
            continue
        for l in links:
            if l in seen:
                continue
            seen.add(l)
            out.append(l)
            if len(out) >= max_users:
                logger.info(f"Reached max_users={max_users} while collecting candidates")
                return out
    return out
