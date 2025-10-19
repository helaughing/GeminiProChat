import asyncio
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

import typer
from tenacity import RetryError

from .browser import BrowserConfig, BrowserManager, interactive_login
from .export import export_csv, export_json
from .filters import de_dupe, pass_filters
from .posts import summarize_posts
from .profile import parse_profile
from .search import collect_candidates
from .utils import (
    DEFAULT_KEYWORDS,
    ensure_dirs,
    get_env_bool,
    get_env_int,
    get_env_list,
    get_output_paths,
    logger,
)

app = typer.Typer(add_completion=False, help="Douyin Jiuquan 50k crawler")


@app.command()
def login(
    headless: bool = typer.Option(True, help="Headless browser"),
    proxy: Optional[str] = typer.Option(None, help="HTTP proxy"),
):
    """Interactive login and save storage state."""
    base = Path(__file__).parent
    state_path = base / "storage_states" / "douyin.json"

    async def _run():
        await interactive_login(headless=headless, proxy=proxy, state_path=state_path)

    asyncio.run(_run())


@app.command()
def run(
    keywords: List[str] = typer.Option(None, "--keywords", "-k", help="Keywords list"),
    min_followers: int = typer.Option(None, "--min-followers", "-m", help="Minimum followers"),
    max_users: int = typer.Option(None, "--max-users", help="Max candidate users"),
    concurrency: int = typer.Option(None, "--concurrency", "-c", help="Concurrency"),
    headless: bool = typer.Option(None, "--headless/--no-headless", help="Headless"),
    proxy: Optional[str] = typer.Option(None, "--proxy", help="HTTP proxy"),
    out_dir: Optional[str] = typer.Option(None, "--out-dir", help="Output directory"),
):
    base = Path(__file__).parent
    ensure_dirs(base)

    # Load env defaults
    kw = keywords or get_env_list("KEYWORDS", DEFAULT_KEYWORDS)
    mf = min_followers if min_followers is not None else get_env_int("MIN_FOLLOWERS", 50_000)
    mu = max_users if max_users is not None else get_env_int("MAX_USERS", 2000)
    cc = concurrency if concurrency is not None else get_env_int("CONCURRENCY", 3)
    hl = headless if headless is not None else get_env_bool("HEADLESS", True)
    pj = proxy or os.getenv("HTTP_PROXY")
    out_base = Path(out_dir) if out_dir else base

    storage_state_path = base / "storage_states" / "douyin.json"
    cfg = BrowserConfig(headless=hl, proxy=pj, storage_state_path=storage_state_path if storage_state_path.exists() else None)

    results: List[Dict[str, Any]] = []
    failed: List[str] = []

    async def worker(urls: asyncio.Queue):
        async with BrowserManager(cfg) as bm:
            page = await bm.new_page()
            # First, collect candidates with a dedicated page for reliability
            # But we only do it once outside
            while True:
                url = await urls.get()
                if url is None:
                    urls.task_done()
                    break
                try:
                    data = await parse_profile(page, url)
                    # Summarize posts
                    n30, avg_v, avg_l, er, last = summarize_posts(data.get("sample_posts", []))
                    data.update({
                        "posts_30d": n30,
                        "avg_views_30d": round(avg_v, 2) if avg_v is not None else None,
                        "avg_likes_30d": round(avg_l, 2) if avg_l is not None else None,
                        "est_engagement_rate_30d": round(er, 4) if er is not None else None,
                        "last_post_time": last,
                    })
                    results.append(data)
                except RetryError as re:
                    logger.warning(f"Parse failed after retries: {url} -> {re}")
                    failed.append(url)
                except Exception as e:
                    logger.warning(f"Parse error: {url} -> {e}")
                    failed.append(url)
                finally:
                    urls.task_done()

    async def main_async():
        async with BrowserManager(cfg) as bm:
            s_page = await bm.new_page()
            candidates = await collect_candidates(s_page, kw, max_users=mu)
        logger.info(f"Collected {len(candidates)} candidate profile links")

        q: asyncio.Queue = asyncio.Queue()
        for u in candidates:
            await q.put(u)
        for _ in range(cc):
            await q.put(None)

        workers = [asyncio.create_task(worker(q)) for _ in range(cc)]
        await q.join()
        for w in workers:
            await w

    asyncio.run(main_async())

    # De-dupe and filter
    results = de_dupe(results)
    before = len(results)
    results = [r for r in results if pass_filters(r, mf, kw)]
    after = len(results)
    logger.info(f"Filtered results: {after}/{before} (min_followers={mf})")

    # Save outputs
    json_path, csv_path = get_output_paths(str(out_base))
    export_json(results, json_path)
    export_csv(results, csv_path)

    # Save failed URLs
    err_path = (Path(out_base) / "errors" / "failed_urls.json")
    err_path.parent.mkdir(parents=True, exist_ok=True)
    err_path.write_text(json.dumps(failed, ensure_ascii=False, indent=2), encoding="utf-8")
    logger.info(f"Failed URLs saved to {err_path}")

    if after < 20:
        logger.warning("Result count < 20. Consider providing cookies (DOYIN_COOKIE or cookies.json) and/or a proxy (HTTP_PROXY) to improve recall.")


if __name__ == "__main__":
    app()
