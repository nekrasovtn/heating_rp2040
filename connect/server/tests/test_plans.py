import uuid

import pytest

from app.plans import entitlement, home_domain
from app.reconcile import nginx_map


def test_terms_and_invitation_are_independent():
    for minutes in (10, 1440, 10080):
        assert entitlement("standard", "365", 1, minutes) == ("standard", 365, False)
        assert entitlement("trial", "lifetime", 1, minutes) == ("standard", 1, True)
    for term, days, minutes in [("custom", 0, 60), ("bad", 10, 60), ("365", 30, 10081)]:
        with pytest.raises(ValueError):
            entitlement("standard", term, days, minutes)


def test_dedicated_routes_exclude_cookie_selector():
    a, b = uuid.uuid4(), uuid.uuid4()
    homes = [{"id": a, "reverse_port": 10004}, {"id": b, "reverse_port": 10005}]
    shared, dedicated = nginx_map(homes, "homes.example.org").split("map $host")
    assert str(a) not in shared and str(b) not in shared
    assert f"{a}.homes.example.org 127.0.0.1:10004;" in dedicated
    assert f"{b}.homes.example.org 127.0.0.1:10005;" in dedicated
    for value in ("*.example.net", "https://homes.test", "localhost", "a; b", "a..b", "127.0.0.1"):
        with pytest.raises(ValueError):
            home_domain(value)
