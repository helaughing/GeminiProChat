from douyin_crawler.utils import parse_cn_number, keyword_match_score


def test_parse_cn_number_basic():
    assert parse_cn_number("5.6w") == 56000
    assert parse_cn_number("12.3万") == 123000
    assert parse_cn_number("8900") == 8900
    assert parse_cn_number("1.2亿") == 120000000
    assert parse_cn_number("3K") == 3000


def test_keyword_match_score():
    texts = ["酒泉达人", "甘肃敦煌之旅"]
    score, matched = keyword_match_score(texts, ["酒泉", "敦煌", "张掖"])
    assert score == 2
    assert set(matched) == {"酒泉", "敦煌"}
