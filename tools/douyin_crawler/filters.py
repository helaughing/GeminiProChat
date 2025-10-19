from typing import Any, Dict, List, Tuple

from .utils import keyword_match_score


def locality_score(record: Dict[str, Any], keywords: List[str]) -> Tuple[int, List[str]]:
    texts = [record.get("nickname"), record.get("bio"), record.get("location_text", "")]
    # Optionally include post descriptions if available
    descs = []
    for p in record.get("sample_posts", [])[:10]:
        d = p.get("desc") or p.get("text")
        if d:
            descs.append(d)
    texts.extend(descs)
    return keyword_match_score(texts, keywords)


def pass_filters(record: Dict[str, Any], min_followers: int, keywords: List[str]) -> bool:
    fans = record.get("follower_count") or 0
    if fans < min_followers:
        return False
    score, matched = locality_score(record, keywords)
    record["locality_score"] = score
    record["matched_keywords"] = matched
    return score >= 1


def de_dupe(records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen = set()
    out: List[Dict[str, Any]] = []
    for r in records:
        key = r.get("sec_user_id") or r.get("uid") or r.get("homepage_url")
        if not key:
            continue
        if key in seen:
            continue
        seen.add(key)
        out.append(r)
    return out
