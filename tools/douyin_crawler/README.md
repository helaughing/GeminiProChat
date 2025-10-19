# Douyin Jiuquan 50k Crawler (Python + Playwright)

One-off crawler to export Douyin creators related to Jiuquan region with follower_count >= 50,000. Outputs CSV and JSON with basic profile info and recent-30d activity estimates.

Features
- Python 3.10+ with Playwright (Chromium)
- Headless by default, supports headed mode
- Optional cookie injection via env DOYIN_COOKIE or cookies.json
- Supports one-time local QR login and persistent storage state
- Random waits/scrolling, UA/Accept-Language tweaks, retry, rate-limit, optional proxy
- CLI via Typer, modular code
- Exports to outputs/ and saves logs/errors

Quick Start
1) Install Python 3.10+ and Node deps for Playwright browsers.

   ```bash
   cd tools/douyin_crawler
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   playwright install chromium
   ```

2) Run without cookies (may have limited results):

   ```bash
   python -m douyin_crawler.cli run
   ```

3) Provide cookies for better stability/recall.
- Put cookies JSON in tools/douyin_crawler/cookies.json (exported via browser devtools), or
- Set env DOYIN_COOKIE to the raw cookie header string, or
- Do a one-time interactive login:

   ```bash
   python -m douyin_crawler.cli login --headless false
   ```

This will prompt a browser window; scan the QR, wait for login, and it will save storage state under storage_states/douyin.json.

CLI
- run options:
  - --keywords / -k: list of keywords (default: ["酒泉","敦煌","肃州","金塔","瓜州","阿克塞","肃北","嘉峪关","张掖"])
  - --min-followers / -m: minimum followers (default: 50000)
  - --max-users: max candidate profiles to parse (default: 2000)
  - --concurrency / -c: concurrent profile pages (default: 3)
  - --headless / --no-headless: headless browser (default: headless)
  - --proxy: HTTP proxy, e.g. http://user:pass@host:port (or HTTP_PROXY env)
  - --out-dir: output directory (default: outputs/)

Env
- KEYWORDS: comma-separated list
- MIN_FOLLOWERS: default 50000
- MAX_USERS: default 2000
- CONCURRENCY: default 3
- HEADLESS: true/false
- HTTP_PROXY: proxy string
- DOYIN_COOKIE: cookie header string

Outputs
- outputs/douyin_jiuquan_50k_YYYYMMDD.{csv,json}
- logs/run_YYYYMMDD_HHMMSS.log
- errors/failed_urls.json

Docker
Build and run the crawler using the included Dockerfile:

```bash
cd tools/douyin_crawler
docker build -t douyin-crawler .
docker run --rm -it \
  -e HEADLESS=true \
  -e MIN_FOLLOWERS=50000 \
  -e HTTP_PROXY=your_proxy_if_any \
  -v $PWD/outputs:/app/tools/douyin_crawler/outputs \
  -v $PWD/logs:/app/tools/douyin_crawler/logs \
  -v $PWD/errors:/app/tools/douyin_crawler/errors \
  douyin-crawler python -m douyin_crawler.cli run
```

Notes
- Without cookies, Douyin may rate-limit and hide more users; you may get < 20 results. The run log will suggest providing cookies/proxy to improve recall.
- The crawler uses heuristic parsing of Douyin's web structure (e.g. RENDER_DATA). DOM changes may require adjustments.
- This tool is for research/demo; respect terms and robots.
