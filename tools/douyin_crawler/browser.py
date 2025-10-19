import asyncio
import json
import os
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

from playwright.async_api import async_playwright, Browser, BrowserContext, Page
from .utils import logger, get_env_bool, get_env_list, get_env_int


UA_POOL = [
    # Common desktop Chrome UAs
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
]

ACCEPT_LANGS = [
    "zh-CN,zh;q=0.9",
    "zh-CN,zh;q=0.9,en;q=0.8",
    "zh,zh-CN;q=0.9,en;q=0.8",
]


@dataclass
class BrowserConfig:
    headless: bool = True
    proxy: Optional[str] = None
    storage_state_path: Optional[Path] = None
    base_dir: Path = Path(__file__).parent


class BrowserManager:
    def __init__(self, cfg: BrowserConfig):
        self.cfg = cfg
        self._pw = None
        self._browser: Optional[Browser] = None
        self._context: Optional[BrowserContext] = None

    async def __aenter__(self):
        self._pw = await async_playwright().start()
        args = [
            "--disable-blink-features=AutomationControlled",
            "--disable-dev-shm-usage",
            "--no-sandbox",
        ]
        proxy_opt = {"server": self.cfg.proxy} if self.cfg.proxy else None
        self._browser = await self._pw.chromium.launch(headless=self.cfg.headless, args=args, proxy=proxy_opt)
        user_agent = random.choice(UA_POOL)
        lang = random.choice(ACCEPT_LANGS)
        extra_http_headers = {"Accept-Language": lang}

        storage_state = None
        if self.cfg.storage_state_path and self.cfg.storage_state_path.exists():
            storage_state = json.loads(self.cfg.storage_state_path.read_text(encoding="utf-8"))

        self._context = await self._browser.new_context(
            user_agent=user_agent,
            locale="zh-CN",
            extra_http_headers=extra_http_headers,
            viewport={"width": 1420, "height": 900},
            storage_state=storage_state,
        )

        # Inject cookie header if DOYIN_COOKIE is present (as header string)
        cookie_header = os.getenv("DOYIN_COOKIE")
        if cookie_header:
            # Fallback: set header for all requests
            await self._context.set_extra_http_headers({"Cookie": cookie_header})

        return self

    async def __aexit__(self, exc_type, exc, tb):
        try:
            if self._context:
                await self._context.close()
            if self._browser:
                await self._browser.close()
        finally:
            if self._pw:
                await self._pw.stop()

    async def new_page(self) -> Page:
        assert self._context is not None
        page = await self._context.new_page()
        page.set_default_timeout(25_000)
        page.set_default_navigation_timeout(35_000)
        return page

    async def save_storage(self, path: Path):
        assert self._context is not None
        state = await self._context.storage_state()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")


async def interactive_login(headless: bool = False, proxy: Optional[str] = None, state_path: Optional[Path] = None):
    cfg = BrowserConfig(headless=headless, proxy=proxy, storage_state_path=None)
    async with BrowserManager(cfg) as bm:
        page = await bm.new_page()
        await page.goto("https://www.douyin.com/")
        logger.info("Open Douyin homepage. Please login via QR within 90 seconds if needed...")
        await page.wait_for_timeout(90_000)
        if state_path:
            await bm.save_storage(state_path)
            logger.info(f"Storage state saved to {state_path}")
