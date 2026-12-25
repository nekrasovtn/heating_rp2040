from datetime import timedelta, timezone
from pathlib import Path

from fastapi.templating import Jinja2Templates

from . import __version__

BASE_DIR = Path(__file__).resolve().parent
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))
MOSCOW = timezone(timedelta(hours=3))


def format_datetime(value) -> str:
    if value is None:
        return "—"
    return value.astimezone(MOSCOW).strftime("%d.%m.%Y %H:%M МСК")


templates.env.filters["dt"] = format_datetime

templates.env.globals["version"] = __version__
templates.env.filters["shortdate"] = lambda d: d.astimezone(MOSCOW).strftime("%d.%m.%Y") if d else "—"
templates.env.filters["shorttime"] = lambda d: d.astimezone(MOSCOW).strftime("%d.%m · %H:%M") if d else "—"
