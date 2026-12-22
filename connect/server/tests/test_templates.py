import pytest

from app.web import templates


@pytest.mark.parametrize("template", ["login.html", "activation.html", "settings.html", "audit.html"])
def test_templates_parse(template: str) -> None:
    assert templates.get_template(template) is not None
