import pytest

from app.web import templates


@pytest.mark.parametrize("template", ["login.html", "activation.html", "settings.html", "audit.html"])
def test_templates_parse(template: str) -> None:
    assert templates.get_template(template) is not None


def test_release_forms_use_explicit_post_url():
    # A control named "action" hides the corresponding DOM property.
    from app.updates import CHANNELS

    page = templates.get_template("updates.html").render(
        info={
            "current": {"channel": "developer", "serial": 1},
            "candidate": {"channel": "developer", "serial": 2},
            "previous": {"channel": "developer", "serial": 1},
            "channel": "developer",
        },
        channels=CHANNELS,
        csrf="test-csrf",
    )
    assert page.count('<form method="post" action="/connect/admin/updates"') == 3
    for operation in ("check", "install", "rollback"):
        assert f'name="action" value="{operation}"' in page
