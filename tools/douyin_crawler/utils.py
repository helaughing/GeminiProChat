import asyncio
import json
import os
import random
import re
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from dotenv import load_dotenv
from rich.console import Console
from rich.logging import RichHandler
import logging

# Initialize logging with rich
console = Console()
logger = logging.getLogger("douyin")
logger.setLevel(logging.INFO)
if not logger.handlers:
    log_dir = Path(__file__).parent / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    file_handler = logging.FileHandler(log_dir / f"run_{ts}.log", encoding="utf-8")
    file_handler.setLevel(logging.INFO)
    formatter = logging.Formatter("%(asctime)s [%(levelname)s] %(message)s")
    file_handler.setFormatter(formatter)
    logger.addHandler(file_handler)
    logger.addHandler(RichHandler(console=console, rich_tracebacks=True))

# Defaults
DEFAULT_KEYWORDS = [
    "酒泉",
    "敦煌",
    "肃州",
    "金塔",
    "瓜州",
    "阿克塞",
    "肃北",
    "嘉峪关",
    "张掖",
]

load_dotenv(override=False)


def get_env_list(name: str, default_list: List[str]) -> List[str]:
    s = os.getenv(name)
    if not s:
        return default_list
    return [x.strip() for x in s.split(",") if x.strip()]


def get_env_bool(name: str, default: bool) -> bool:
    s = os.getenv(name)
    if s is None:
        return default
    return s.lower() in {"1", "true", "yes", "on"}


def get_env_int(name: str, default: int) -> int:
    s = os.getenv(name)
    if not s:
        return default
    try:
        return int(s)
    except Exception:
        return default


# Follower count parsing
_CN_UNITS = {
    "w": 10_000,
    "万": 10_000,
    "W": 10_000,
    "亿": 100_000_000,
    "k": 1_000,
    "K": 1_000,
}


def parse_cn_number(text: str) -> Optional[int]:
    if not text:
        return None
    s = text.strip().replace(",", "")
    # e.g. 5.6w, 12.3万, 8900, 1.2亿
    m = re.match(r"([\d.]+)\s*([a-zA-Z万亿]?)", s)
    if not m:
        # Try to extract digits
        digits = re.findall(r"\d+", s)
        if digits:
            try:
                return int("".join(digits))
            except Exception:
                return None
        return None
    number = float(m.group(1))
    unit = m.group(2)
    if unit:
        mul = _CN_UNITS.get(unit, 1)
        return int(number * mul)
    return int(number)


async def arand_sleep(a: float = 0.3, b: float = 1.2):
    await asyncio.sleep(random.uniform(a, b))


def jitter_sleep(a: float = 0.1, b: float = 0.6):
    time.sleep(random.uniform(a, b))


def ts_date() -> str:
    return datetime.now().strftime("%Y%m%d")


def ts_filename(prefix: str, ext: str) -> str:
    return f"{prefix}_{ts_date()}.{ext}"


def ensure_dirs(base: Path) -> Tuple[Path, Path, Path]:
    out_dir = base / "outputs"
    err_dir = base / "errors"
    log_dir = base / "logs"
    out_dir.mkdir(parents=True, exist_ok=True)
    err_dir.mkdir(parents=True, exist_ok=True)
    log_dir.mkdir(parents=True, exist_ok=True)
    return out_dir, err_dir, log_dir


def keyword_match_score(texts: Iterable[str], keywords: List[str]) -> Tuple[int, List[str]]:
    hay = " ".join([t for t in texts if t])
    matched = sorted({kw for kw in keywords if kw in hay})
    return (len(matched), matched)


def to_jsonable(o: Any) -> Any:
    try:
        json.dumps(o)
        return o
    except Exception:
        return str(o)


def filter_recent_posts(posts: List[Dict[str, Any]], days: int = 30) -> List[Dict[str, Any]]:
    cutoff = datetime.now() - timedelta(days=days)
    res = []
    for p in posts:
        t = p.get("create_time")
        if isinstance(t, (int, float)):
            dt = datetime.fromtimestamp(int(t))
        elif isinstance(t, str):
            try:
                dt = datetime.fromisoformat(t)
            except Exception:
                continue
        else:
            continue
        if dt >= cutoff:
            res.append(p)
    return res


def compute_post_stats(posts: List[Dict[str, Any]]) -> Tuple[int, Optional[float], Optional[float], Optional[float]]:
    if not posts:
        return 0, None, None, None
    views = []
    likes = []
    ers = []
    for p in posts:
        v = p.get("play_count") or p.get("view_count") or p.get("statistics", {}).get("play_count")
        l = p.get("digg_count") or p.get("like_count") or p.get("statistics", {}).get("digg_count")
        c = p.get("comment_count") or p.get("statistics", {}).get("comment_count")
        s = p.get("share_count") or p.get("statistics", {}).get("share_count")
        if v is not None:
            try:
                v = int(v)
            except Exception:
                v = parse_cn_number(str(v)) or 0
        else:
            v = 0
        if l is not None:
            try:
                l = int(l)
            except Exception:
                l = parse_cn_number(str(l)) or 0
        else:
            l = 0
        views.append(v)
        likes.append(l)
        if v > 0:
            ers.append((l + (c or 0) + (s or 0)) / v)
    n = len(posts)
    avg_v = sum(views) / n if n else None
    avg_l = sum(likes) / n if n else None
    er = sum(ers) / len(ers) if ers else None
    return n, avg_v, avg_l, er


def get_output_paths(base_dir: Optional[str] = None) -> Tuple[Path, Path]:
    base = Path(base_dir) if base_dir else Path(__file__).parent
    out_dir = base / "outputs"
    name = ts_filename("douyin_jiuquan_50k", "json")
    json_path = out_dir / name
    csv_path = out_dir / name.replace(".json", ".csv")
    return json_path, csv_path


def load_cookies_from_env_or_file(base_dir: Path) -> Optional[List[Dict[str, Any]]]:
    # If DOYIN_COOKIE is provided as a raw header, convert to Playwright cookies not straightforward.
    # We will support JSON cookies file preferred. If DOYIN_COOKIE provided, we set header via context.add_cookies later.
    cookie_file = base_dir / "cookies.json"
    if cookie_file.exists():
        try:
            data = json.loads(cookie_file.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception as e:
            logger.warning(f"Failed to load cookies.json: {e}")
    return None
