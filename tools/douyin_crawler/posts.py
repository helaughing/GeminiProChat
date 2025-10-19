from typing import Any, Dict, List, Optional, Tuple

from .utils import compute_post_stats, filter_recent_posts


def summarize_posts(posts: List[Dict[str, Any]], days: int = 30) -> Tuple[int, Optional[float], Optional[float], Optional[float], Optional[int]]:
    recents = filter_recent_posts(posts, days=days)
    n30, avg_v, avg_l, er = compute_post_stats(recents if recents else posts[:20])
    last_time = None
    if posts:
        try:
            last_time = max([p.get("create_time") for p in posts if p.get("create_time")])
        except Exception:
            last_time = None
    return n30, avg_v, avg_l, er, last_time
