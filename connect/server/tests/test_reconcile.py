from __future__ import annotations

import uuid

from app.reconcile import chisel_users, nginx_map, read_pending
from app.outbox import queue_secret


def test_chisel_acl_is_single_anchored_reverse_endpoint(tmp_path) -> None:
    first = uuid.uuid4()
    second = uuid.uuid4()
    homes = [
        {"id": first, "reverse_port": 10001},
        {"id": second, "reverse_port": 10002},
    ]
    users, missing = chisel_users(homes, {}, {first: "a" * 43, second: "b" * 43})
    assert not missing
    assert users[f"{first}:{'a' * 43}"] == ["^R:127\\.0\\.0\\.1:10001$"]
    assert all("socks" not in rule and rule.startswith("^") and rule.endswith("$") for rules in users.values() for rule in rules)


def test_missing_secret_is_fail_closed() -> None:
    home_id = uuid.uuid4()
    users, missing = chisel_users([{"id": home_id, "reverse_port": 10001}], {}, {})
    assert users == {}
    assert missing == [str(home_id)]


def test_nginx_map_has_empty_default(tmp_path) -> None:
    home_id = uuid.uuid4()
    content = nginx_map([{"id": home_id, "reverse_port": 10001}])
    assert 'default "";' in content
    assert f"{home_id} 127.0.0.1:10001;" in content


def test_outbox_round_trip_without_database_secret(tmp_path) -> None:
    home_id = uuid.uuid4()
    secret = "z" * 43
    queue_secret(tmp_path, home_id, secret, 9)
    pending, files = read_pending(tmp_path)
    assert pending[home_id] == (secret, 9)
    assert files == [tmp_path / f"{home_id}.json"]
