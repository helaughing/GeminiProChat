from douyin_crawler.filters import pass_filters


def test_pass_filters_locality():
    record = {
        "follower_count": 60000,
        "nickname": "酒泉摄影",
        "bio": "热爱敦煌文化",
    }
    assert pass_filters(record, 50000, ["酒泉", "敦煌"]) is True

    record2 = {
        "follower_count": 60000,
        "nickname": "异地美食",
        "bio": "分享美食",
    }
    assert pass_filters(record2, 50000, ["酒泉", "敦煌"]) is False
