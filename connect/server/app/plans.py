"""Invitation validity and entitlement are intentionally independent."""
import re
from datetime import datetime, timezone

LIFETIME_END = datetime(9999, 1, 1, tzinfo=timezone.utc)
TERMS = {"custom": "Свой срок", "30": "Месяц · 30 дней", "90": "3 месяца · 90 дней",
         "180": "Полгода · 180 дней", "365": "Год · 365 дней", "730": "2 года · 730 дней",
         "lifetime": "Бессрочно"}
INVITATIONS = {10: "10 минут", 60: "1 час", 360: "6 часов", 1440: "24 часа",
               4320: "3 дня", 10080: "7 дней"}


def entitlement(plan, term, days, minutes):
    if plan not in {"trial", "standard"} or term not in TERMS or minutes not in INVITATIONS:
        raise ValueError("Invalid activation parameters")
    if term == "lifetime":
        return "standard", 1, True
    days = days if term == "custom" else int(term)
    if not 1 <= days <= 3660:
        raise ValueError("Invalid duration")
    return plan, days, False


def home_domain(raw: str) -> str:
    value = raw.strip().lower()
    labels = value.split(".")
    if (len(value) > 216 or len(labels) < 2 or labels[-1].isdigit() or
            not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels)):
        raise ValueError("Invalid domain")
    return value
