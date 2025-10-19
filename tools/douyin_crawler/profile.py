import json
import re
from typing import Any, Dict, List, Optional

from playwright.async_api import Page
from tenacity import retry, stop_after_attempt, wait_random

from .utils import logger, parse_cn_number


RENDER_DATA_SEL = "script#RENDER_DATA"


def _safe_get(d: Dict[str, Any], *keys: str) -> Optional[Any]:
    cur: Any = d
    for k in keys:
        if isinstance(cur, dict) and k in cur:
            cur = cur[k]
        else:
            return None
    return cur


def decode_render_data(raw: str) -> Optional[Dict[str, Any]]:
    try:
        # Douyin encodes JSON with URI component style
        decoded = json.loads(raw)
    except Exception:
        try:
            from urllib.parse import unquote

            decoded = json.loads(unquote(raw))
        except Exception:
            return None
    # The RENDER_DATA is often a dict mapping to large nested pages
    if isinstance(decoded, dict):
        return decoded
    return None


def parse_user_from_render(render: Dict[str, Any]) -> Dict[str, Any]:
    # Heuristics: look for user object and stats in render dict
    text = json.dumps(render, ensure_ascii=False)
    # Extract sec_uid and uid heuristically
    m_sec = re.search(r'"sec_uid"\s*:\s*"([^"]+)"', text)
    m_uid = re.search(r'"uid"\s*:\s*"([^"]+)"', text)
    m_nick = re.search(r'"nickname"\s*:\s*"([^"]+)"', text)
    m_sign = re.search(r'"signature"\s*:\s*"([^"]*)"', text)
    m_avatar = re.search(r'"avatar_larger"\s*:\s*\{[^\}]*"url_list"\s*:\s*\[\s*"([^"]+)"', text)
    m_verified = re.search(r'"enterprise_verify_reason"\s*:\s*"([^"]*)"', text)

    # Stats
    m_fans = re.search(r'"follower_count"\s*:\s*(\d+)', text)
    m_following = re.search(r'"following_count"\s*:\s*(\d+)', text)
    m_like = re.search(r'"total_favorited"\s*:\s*(\d+)', text)

    data: Dict[str, Any] = {
        "uid": m_uid.group(1) if m_uid else None,
        "sec_user_id": m_sec.group(1) if m_sec else None,
        "nickname": m_nick.group(1) if m_nick else None,
        "bio": m_sign.group(1) if m_sign else None,
        "avatar_url": m_avatar.group(1) if m_avatar else None,
        "verified": True if (m_verified and m_verified.group(1)) else False,
    }

    if m_fans:
        data["follower_count"] = int(m_fans.group(1))
    if m_following:
        data["following_count"] = int(m_following.group(1))
    if m_like:
        data["like_count"] = int(m_like.group(1))

    # Attempt to collect recent posts info in feeds/aweme_list
    posts: List[Dict[str, Any]] = []
    try:
        # heuristic: collect any occurrences of aweme list
        rr = render
        text = json.dumps(rr, ensure_ascii=False)
        # Simplified parse: find blocks with play_count/digg_count/create_time
        for m in re.finditer(r'\{[^\}]*"create_time"\s*:\s*(\d+)[^\}]*\}', text):
            frag = m.group(0)
            p: Dict[str, Any] = {}
            t = re.search(r'"create_time"\s*:\s*(\d+)', frag)
            v = re.search(r'"play_count"\s*:\s*(\d+)', frag)
            l = re.search(r'"digg_count"\s*:\s*(\d+)', frag)
            c = re.search(r'"comment_count"\s*:\s*(\d+)', frag)
            s = re.search(r'"share_count"\s*:\s*(\d+)', frag)
            if t:
                p["create_time"] = int(t.group(1))
                if v:
                    p["play_count"] = int(v.group(1))
                if l:
                    p["digg_count"] = int(l.group(1))
                if c:
                    p["comment_count"] = int(c.group(1))
                if s:
                    p["share_count"] = int(s.group(1))
                posts.append(p)
    except Exception:
        pass

    data["sample_posts"] = posts[:30]

    return data


@retry(stop=stop_after_attempt(3), wait=wait_random(min=0.8, max=2.0))
async def parse_profile(page: Page, url: str) -> Dict[str, Any]:
    await page.goto(url)
    await page.wait_for_load_state("domcontentloaded")
    # Try to get RENDER_DATA
    try:
        el = await page.query_selector(RENDER_DATA_SEL)
        raw = await el.text_content() if el else None
        if raw:
            render = decode_render_data(raw)
            if render:
                data = parse_user_from_render(render)
            else:
                data = {}
        else:
            data = {}
    except Exception as e:
        logger.debug(f"RENDER_DATA parse failed: {e}")
        data = {}

    # Fallbacks from visible DOM for follower count etc.
    if "follower_count" not in data or data["follower_count"] is None:
        try:
            fans_txt = await page.inner_text("text=/粉丝/ >> xpath=ancestor::div[1]")
            num = parse_cn_number(fans_txt)
            if num:
                data["follower_count"] = int(num)
        except Exception:
            pass

    if "nickname" not in data or not data["nickname"]:
        try:
            title = await page.title()
            data["nickname"] = title.replace("在抖音", "").strip()
        except Exception:
            pass

    data["homepage_url"] = url

    return data
