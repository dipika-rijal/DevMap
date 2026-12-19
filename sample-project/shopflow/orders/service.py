from db import queries
from users import store as users_store

from . import pricing
from .models import Order


def create_order(user_id, items):
    if users_store.get(user_id) is None:
        raise LookupError("unknown user")
    order_id = queries.run(
        "INSERT INTO orders (user_id, total_cents) VALUES (?, ?)",
        user_id, pricing.total_cents(items),
    )
    return Order(order_id, user_id, items)


def mark_paid(order_id):
    queries.run("UPDATE orders SET status = 'paid' WHERE id = ?", order_id)


def for_user(user_id):
    return queries.many("SELECT * FROM orders WHERE user_id = ?", user_id)
