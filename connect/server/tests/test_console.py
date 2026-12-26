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


@pytest.fixture
async def messaging(console):
    client, post, pool, settings = console
    assert (await client.get("notices")).status_code == 200
    assert (await client.post("notices/enable", data={"csrf": "invalid"})).status_code == 403
    for _ in range(2):
        assert (await post("notices/enable")).status_code == 303
    assert (await post("notices/settings", sender="Тест", promo_limit=2)).status_code == 303
    admin = await pool.fetchval("SELECT id FROM admin_users LIMIT 1")
    homes = []
    for days in (365, 30, 30, 365):
        invite = await services.create_activation(pool, admin, "standard", days)
        home = await services.activate_home(pool, settings, invite["code"], None)
        homes.append(home)
    await pool.execute(
        "UPDATE homes SET subscription_until=now()-interval '1 day' WHERE id=$1",
        uuid.UUID(homes[2]["home_id"]),
    )
    await pool.execute("UPDATE homes SET status='revoked' WHERE id=$1", uuid.UUID(homes[3]["home_id"]))

    async def api(i, route="notices", **data):
        return await client.post(
            "https://localhost/connect/api/v1/homes/" + route,
            json=data,
            headers={"Authorization": "Bearer " + homes[i]["access_token"]},
        )

    async def draft(kind="promo", audience="all", title="Акция"):
        result = await post("notices/preview", kind=kind, audience=audience, title=title, body="Только тест")
        assert result.status_code == 200
        match = re.search(r'action="/connect/admin/(notices/[a-f0-9-]+)/send"', result.text)
        return match[1] if match else None

    return client, post, pool, homes, api, draft


async def test_consent_cap_month_and_ack(messaging):
    client, post, pool, homes, api, draft = messaging
    assert (await api(3)).status_code == 403
    assert (await api(0)).json()["allowed"] is False
    assert await draft() is not None
    assert (await api(0, consent=True, sender="Не тот")).status_code == 409
    for i in [0, 1]:
        assert (await api(i, consent=True, sender="Тест")).json()["allowed"]
    first = await draft(audience="year")
    assert (await post(first + "/send")).status_code == 400
    assert (await api(0)).json()["messages"] == []
    assert (await post(first + "/send", confirmed="on")).status_code == 303
    assert (await post(first + "/send", confirmed="on")).status_code == 409
    assert (await api(1)).json()["messages"] == []
    messages = (await api(0)).json()["messages"]
    assert len(messages) == 1
    assert (await api(1, ack=[messages[0]["id"]])).status_code == 200
    assert (await api(0)).json()["messages"] == messages
    assert (await api(0, ack=[messages[0]["id"]])).json()["messages"] == []
    a, b = await draft(audience="year"), await draft(audience="year")
    results = await asyncio.gather(post(a + "/send", confirmed="on"), post(b + "/send", confirmed="on"))
    assert sorted(r.status_code for r in results) == [303, 409]
    assert await draft(audience="year") is None
    general = await draft("important", "all", "Сервис")
    assert (await post(general + "/send", confirmed="on")).status_code == 303
    assert len((await api(2)).json()["messages"]) == 1
    assert len((await api(0)).json()["messages"]) == 2
    assert "Сервис" in (await client.get("notices")).text
    assert "Уведомления за месяц" in (await client.get("homes/" + homes[0]["home_id"])).text
    assert (await post(general + "/stop")).status_code == 303
    assert (await api(2)).json()["messages"] == []
    assert await pool.fetchval("SELECT count(*) FROM notice_targets WHERE delivered_at IS NOT NULL") == 1
    await pool.execute(
        "UPDATE notices SET sent_at=now()-interval '32 days',expires_at=now()-interval '25 days'"
    )
    assert await draft(audience="year")
    assert await draft(audience="expired") is not None  # invitation only


async def test_withdrawal_and_recheck(messaging):
    client, post, pool, homes, api, draft = messaging
    assert (await api(0, consent=True, sender="Тест")).status_code == 200
    pending = await draft()
    assert (await post(pending + "/send", confirmed="on")).status_code == 303
    preview = await draft()
    await api(0, consent=False)
    await api(1, consent=True, sender="Тест")
    assert (await post(preview + "/send", confirmed="on")).status_code == 409
    await api(0, consent=True, sender="Тест")
    assert (await api(0)).json()["messages"] == []
    assert (await post("notices/settings", sender="Иной", promo_limit=1)).status_code == 303
    assert not (await api(0)).json()["allowed"]
    assert await draft() is None
    assert (await client.get("support")).status_code == 200


async def test_private_question(messaging):
    client, post, pool, homes, api, draft = messaging
    who = dict(author_key="1" * 64)
    assert (await api(0, "support", **who, kind="idea", text="mail@example.com")).status_code == 400
    for _ in range(2):
        result = await api(0, "support", **who, kind="idea", text="Функция <script>bad()</script>")
        assert len(result.json()["requests"]) == 1
    number = result.json()["requests"][0]["id"]
    assert (await api(1, "support", **who)).json()["requests"] == []
    assert (await api(0, "support", author_key="2" * 64)).json()["requests"] == []
    html = (await client.get("support?kind=idea")).text
    assert "&lt;script&gt;" in html and "<script>bad()" not in html
    assert (await post(f"support/{number}", action="review", state="open")).status_code == 303
    assert (
        await post(f"support/{number}", action="answered", state="review", answer="Спасибо")
    ).status_code == 303
    assert (
        await post(f"support/{number}", action="answered", state="review", answer="Повтор")
    ).status_code == 409
    assert (await api(0, "support", **who)).json()["requests"][0]["answer"] == "Спасибо"
    assert (await api(0)).json()["messages"] == []
    assert "Спасибо" not in (await client.get("audit")).text


async def test_reduced_limit_and_renewed_year(messaging):
    client, post, pool, homes, api, draft = messaging
    assert (await api(1, consent=True, sender="Тест")).status_code == 200
    assert await draft(audience="year") is None
    assert (await post("homes/" + homes[1]["home_id"] + "/extend", days=365)).status_code == 303
    for _ in range(2):
        pending = await draft(audience="year")
        assert (await post(pending + "/send", confirmed="on")).status_code == 303
    assert (await post("notices/settings", sender="Тест", promo_limit=1)).status_code == 303
    assert len((await api(1)).json()["messages"]) == 1
    assert (await post("notices/settings", sender="Тест", promo_limit=0)).status_code == 303
    assert not (await api(1)).json()["messages"]


async def test_mobile_delivery_is_private_and_service_only(messaging):
    client, post, pool, homes, api, draft = messaging

    async def enroll(i, key):
        return (await api(i, "mobile", author_key=key * 64, installation=key * 32)).json()["token"]

    async def read(token, action="inbox"):
        return await client.post(
            "https://localhost/connect/api/v1/mobile/" + action, headers={"Authorization": "Bearer " + token}
        )

    one, two, other = await enroll(0, "1"), await enroll(0, "2"), await enroll(1, "1")
    assert (await read(homes[0]["access_token"])).status_code == 401
    await api(0, consent=True, sender="Тест")
    for pending in [await draft(), await draft("important", "year", "Сервис")]:
        assert (await post(pending + "/send", confirmed="on")).status_code == 303
    ids = [m["id"] for m in (await api(0)).json()["messages"]]
    assert len(ids) == 2
    await api(0, ack=ids)
    number = (await api(0, "support", author_key="1" * 64, kind="question", text="Личный вопрос")).json()[
        "requests"
    ][0]["id"]
    await post(f"support/{number}", action="answered", state="open", answer="Ответ")
    result = (await read(one)).json()
    assert [m["title"] for m in result["messages"]] == ["Сервис"]
    assert result["answers"] == [number] and "Ответ" not in str(result)
    assert (await read(two)).json()["answers"] == []
    assert (await read(other)).json() == {"messages": [], "answers": []}
    rotated = await enroll(0, "1")
    assert (await read(one)).status_code == 401
    assert (await read(rotated, "disconnect")).status_code == 200
    assert (await read(rotated)).status_code == 401
    await pool.execute("UPDATE notice_phones SET expires_at=now()")
    assert (await read(two)).status_code == 401


async def test_first_offer_is_private_and_prompt_is_once(messaging):
    client, post, pool, homes, api, draft = messaging
    for i in range(2):
        await api(i)
    campaign = await draft()
    assert (await api(0)).json()["prompt_id"] is None
    assert (await post(campaign + "/send", confirmed="on")).status_code == 303
    prompt = (await api(0)).json()
    key = prompt["prompt_id"]
    assert key and not prompt["messages"] and "Только тест" not in str(prompt)
    assert await pool.fetchval("SELECT count(*) FROM notice_targets") == 0
    assert (await api(0, consent=True, sender="Тест", accept_prompt=key)).status_code == 409
    for i in range(2):
        raced = await asyncio.gather(api(i, claim_prompt=key), api(i, claim_prompt=key))
        assert sorted(r.status_code for r in raced) == [200, 409]
        assert not (await api(i)).json()["prompt_id"]
    assert "Выдано запросов согласия · 2 из 2" in (await client.get("notices")).text
    result = (await api(0, consent=True, sender="Тест", accept_prompt=key)).json()
    assert [m["id"] for m in result["messages"]] == [key]
    assert (await api(1)).json()["messages"] == []
    await api(0, consent=False)
    assert await draft() is None
    assert (await api(0, consent=True, sender="Тест", accept_prompt=key)).status_code == 409
    await post(campaign + "/stop")
    assert (await api(1, consent=True, sender="Тест", accept_prompt=key)).status_code == 409
    assert not (await api(1)).json()["allowed"]


async def test_invitation_scope_expiry_limit_and_sender(messaging):
    client, post, pool, homes, api, draft = messaging
    for i in range(2):
        await api(i)
    for reason in ("expiry", "limit", "sender"):
        campaign = await draft(audience="year")
        assert (await post(campaign + "/send", confirmed="on")).status_code == 303
        assert not (await api(1)).json()["prompt_id"]
        key = (await api(0)).json()["prompt_id"]
        assert key
        if reason == "expiry":
            await pool.execute("UPDATE notices SET expires_at=now()-interval '1 minute'")
        elif reason == "limit":
            await post("notices/settings", sender="Тест", promo_limit=0)
            await post("notices/settings", sender="Тест", promo_limit=2)
        else:
            await post("notices/settings", sender="Другой", promo_limit=2)
        assert not (await api(0)).json()["prompt_id"]
        assert (await api(0, claim_prompt=key)).status_code == 409


async def test_promo_setup_keeps_composer_and_service_available(messaging):
    client, post, pool, homes, api, draft = messaging
    for sender, limit in [("", 2), ("Тест", 0)]:
        await post("notices/settings", sender=sender, promo_limit=limit)
        html = await post(
            "notices/preview",
            kind="promo",
            audience="year",
            title='Акция "Зима"',
            body="Предложение для дома",
        )
        assert html.status_code == 200
        assert 'id="promo-retry"' in html.text and "Предложение для дома" in html.text
        assert 'value="year" selected' in html.text and 'value="promo" checked' in html.text
        assert 'value="Акция &#34;Зима&#34;"' in html.text
        assert await pool.fetchval("SELECT count(*) FROM notices WHERE kind='promo'") == 0
        assert await draft("important", "all", "Сервис")
    await api(0)
    response = await client.post(
        "notices/settings",
        headers={"accept": "application/json"},
        data={"sender": "  Тест  ", "promo_limit": 2, "csrf": client.cookies["connect_csrf"]},
    )
    assert response.json() == {"sender": "Тест", "promo_limit": 2}
    assert await draft(audience="year")
