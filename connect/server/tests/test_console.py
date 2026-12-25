"""Use an explicit scratch PostgreSQL DSN, never the application database by default."""

import asyncio
import base64
import os
import re
import secrets
import uuid
from datetime import timedelta

import asyncpg
import httpx
import pytest

from app import db, services
from app.security import digest

DSN = os.getenv("CONNECT_TEST_DATABASE_URL")
ADMIN = "/connect/admin"


def test_all_templates_compile():
    from app.web import templates

    for template in templates.env.list_templates():
        templates.get_template(template)


@pytest.fixture
async def console(monkeypatch, tmp_path):
    if not DSN:
        pytest.skip("Set CONNECT_TEST_DATABASE_URL to run the PostgreSQL integration tests")
    monkeypatch.setenv("CONNECT_DOMAIN", "localhost")
    monkeypatch.setenv("CONNECT_OUTBOX", str(tmp_path))
    monkeypatch.setenv("CONNECT_DATABASE_URL", DSN)
    for k in ("CONNECT_LEASE_KEY", "CONNECT_CHISEL_FINGERPRINT"):
        monkeypatch.setenv(k, base64.b64encode(secrets.token_bytes(32)).decode())
    from app.main import MIGRATIONS, create_app

    schema = "test_" + uuid.uuid4().hex
    async with asyncpg.create_pool(DSN, min_size=1, server_settings={"search_path": schema}) as pool:
        await pool.execute(f"CREATE SCHEMA {schema}")
        try:
            await db.migrate(pool, MIGRATIONS)
            app = create_app()
            app.state.pool = pool
            token = secrets.token_urlsafe(40)
            csrf = secrets.token_urlsafe(40)
            uid = await pool.fetchval(
                "INSERT INTO admin_users(username,password_hash,totp_secret) VALUES('test','-','-') RETURNING id"
            )
            await pool.execute(
                "INSERT INTO admin_sessions(token_hash,csrf_hash,admin_id,expires_at) "
                "VALUES($1,$2,$3,now()+interval '10 minutes')",
                digest(token),
                digest(csrf),
                uid,
            )
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="https://localhost" + ADMIN + "/",
                headers={"origin": "https://localhost"},
            ) as client:
                assert (await client.get("equipment")).status_code == 303
                assert (await client.post("equipment/enable", data={"csrf": csrf})).status_code == 401
                client.cookies.update({"connect_admin": token, "connect_csrf": csrf})
                assert "Подключить склад" in (await client.get("equipment")).text
                assert (await client.post("equipment/enable", data={"csrf": "x"})).status_code == 403
                assert (
                    await client.post(
                        "equipment/enable", data={"csrf": csrf}, headers={"origin": "https://other.invalid"}
                    )
                ).status_code == 403

                async def post(path, **values):
                    return await client.post(path, data=dict(csrf=csrf, **values))

                for _ in range(2):
                    assert (await post("equipment/enable")).status_code == 303
                batch = dict(sku="SF", quantity=4, reference=str(uuid.uuid4()))
                for _ in range(2):
                    assert (await post("equipment/batches", **batch)).status_code == 303
                assert await pool.fetchval("SELECT count(*) FROM stock_units") == 4
                yield client, post, pool, app.state.settings
        finally:
            await pool.execute(f"DROP SCHEMA {schema} CASCADE")


def unit(index):
    return f"equipment/unit/BL-SF-00001-{index:03}"


def invitation(response):
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    return re.search(r"activate\?code=([A-Za-z0-9_-]+)", response.text)[1]


async def test_warehouse_qr_and_credit(console):
    client, post, pool, settings = console
    labels = await client.get("equipment/labels/1")
    assert "BL-SF-00001-004" in labels.text and "activation=" not in labels.text
    for i in [1, 2]:
        assert (await post(unit(i), revision=0, action="sell")).status_code == 303
    code = invitation(await post(unit(1), revision=1, action="issue", minutes=10))
    assert code not in (await client.get(unit(1))).text
    assert code not in (await client.get("audit")).text
    assert await pool.fetchval("SELECT code_hash FROM activation_codes") == digest(code)
    second = invitation(await post(unit(1), revision=2, action="issue"))
    with pytest.raises(services.ActivationError):
        await services.activate_home(pool, settings, code, None)
    home = await services.activate_home(pool, settings, second, "private-client-name")
    uid = uuid.UUID(home["home_id"])
    with pytest.raises(services.ActivationError):
        await services.activate_home(pool, settings, second, None)
    assert (await post(unit(1), revision=3, action="issue")).status_code == 409
    assert (
        await post(unit(1), revision=3, action="replace", replacement="BL-SF-00001-003")
    ).status_code == 303
    assert (await post(unit(3), revision=1, action="credit", home=str(uid))).status_code == 409
    results = await asyncio.gather(
        *(post(unit(2), revision=1, action="credit", home=str(uid)) for _ in range(2))
    )
    assert sorted(result.status_code for result in results) == [303, 409]
    row = await pool.fetchrow("SELECT label,subscription_until FROM homes WHERE id=$1", uid)
    assert row["subscription_until"] == home["subscription_until"] + timedelta(days=90)
    assert row["label"] == "Дом " + uid.hex[:8]
    path = "homes/" + str(uid)
    assert (await post(path + "/rename", label="test@example.org")).status_code == 400
    assert (await post(path + "/rename", label="Дача")).status_code == 303
    assert (await post(path + "/clear_alias")).status_code == 303
    assert "Дача" not in (await client.get(path)).text
    for page in [
        "/connect/admin?period=7&metric=sales",
        "homes",
        path,
        "equipment",
        "equipment?tab=models",
        "equipment?tab=batches",
        "invitations",
        "invitations?state=used",
        "audit",
        "updates",
        "server",
        "settings",
    ]:
        response = await client.get(httpx.URL("https://localhost" + page) if page.startswith("/") else page)
        assert response.status_code == 200
        assert second not in response.text and "private-client-name" not in response.text


async def test_replacement_expiry_and_returns(console):
    client, post, pool, settings = console
    assert (
        await post("equipment/models", sku="SF", title="Умягчитель", days=180, edit="true", active="on")
    ).status_code == 303
    assert (
        await post("equipment/batches", sku="SF", quantity=1, reference=str(uuid.uuid4()))
    ).status_code == 303
    serial = await pool.fetchval("SELECT serial FROM stock_units WHERE batch<>1")
    assert (await post(unit(1), revision=0, action="sell")).status_code == 303
    first = invitation(await post(unit(1), revision=1, action="issue"))
    assert (await post(unit(1), revision=2, action="replace", replacement=serial)).status_code == 303
    path = "equipment/unit/" + serial
    assert await pool.fetchval("SELECT days FROM stock_register WHERE serial=$1", serial) == 90
    second = invitation(await post(path, revision=1, action="issue"))
    assert (await post(path, revision=2, action="return")).status_code == 303
    for code in (first, second):
        with pytest.raises(services.ActivationError):
            await services.activate_home(pool, settings, code, None)
    assert (await post(path, revision=3, action="sell")).status_code == 409
    assert not await pool.fetchval("SELECT count(*) FROM homes")


async def test_expired_voucher_and_failed_credit(console):
    client, post, pool, settings = console
    await post(unit(1), revision=0, action="sell")
    code = invitation(await post(unit(1), revision=1, action="issue", minutes=10080))
    row = await pool.fetchrow("SELECT expires_at-created_at AS valid_for FROM activation_codes")
    assert row["valid_for"] == timedelta(days=7)
    assert (await post(unit(1), revision=2, action="credit", home=str(uuid.uuid4()))).status_code == 409
    assert await pool.fetchval("SELECT stage FROM stock_register WHERE activation IS NOT NULL") == "issued"
    await pool.execute("UPDATE activation_codes SET expires_at=now()-interval '1 second'")
    with pytest.raises(services.ActivationError):
        await services.activate_home(pool, settings, code, None)
    assert await pool.fetchval("SELECT stage FROM stock_register WHERE activation IS NOT NULL") == "sold"
    code = invitation(await post(unit(1), revision=2, action="issue", minutes=10))
    assert (await post(unit(1), revision=3, action="cancel")).status_code == 303
    with pytest.raises(services.ActivationError):
        await services.activate_home(pool, settings, code, None)
