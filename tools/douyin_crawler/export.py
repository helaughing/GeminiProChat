import json
from pathlib import Path
from typing import Any, Dict, List

import pandas as pd

from .utils import logger


FIELDS = [
    "uid",
    "sec_user_id",
    "nickname",
    "homepage_url",
    "avatar_url",
    "verified",
    "bio",
    "location_text",
    "follower_count",
    "following_count",
    "like_count",
    "posts_30d",
    "avg_views_30d",
    "avg_likes_30d",
    "est_engagement_rate_30d",
    "locality_score",
    "matched_keywords",
    "last_post_time",
    "sample_posts",
]


def export_json(records: List[Dict[str, Any]], path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=2)
    logger.info(f"JSON saved to {path}")


def export_csv(records: List[Dict[str, Any]], path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    # Flatten sample_posts as JSON string, matched_keywords as comma string
    rows = []
    for r in records:
        row = {k: r.get(k) for k in FIELDS}
        sp = row.get("sample_posts")
        row["sample_posts"] = json.dumps(sp, ensure_ascii=False) if sp else "[]"
        mk = row.get("matched_keywords")
        if isinstance(mk, list):
            row["matched_keywords"] = ",".join(mk)
        rows.append(row)
    df = pd.DataFrame(rows, columns=FIELDS)
    df.to_csv(path, index=False, encoding="utf-8-sig")
    logger.info(f"CSV saved to {path}")
