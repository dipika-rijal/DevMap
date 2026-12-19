from db import queries
from utils import validators

from .models import User


def create(email, name, password_hash):
    validators.require(name, "name")
    if not validators.is_email(email):
        raise ValueError("invalid email")
    user_id = queries.run(
        "INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)",
        email, name, password_hash,
    )
    return User(user_id, email, name, password_hash)


def find_by_email(email):
    row = queries.one("SELECT * FROM users WHERE email = ?", email)
    return User(**row) if row else None


def get(user_id):
    row = queries.one("SELECT * FROM users WHERE id = ?", user_id)
    return User(**row) if row else None
