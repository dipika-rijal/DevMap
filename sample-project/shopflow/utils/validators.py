import re

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def is_email(value):
    return bool(EMAIL.match(value))


def require(value, name):
    if not value:
        raise ValueError(f"{name} is required")
    return value
