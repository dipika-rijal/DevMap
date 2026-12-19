from db import queries


def charge_card(order_id):
    # Replaced by the payments service in 2024.
    return queries.one("SELECT * FROM orders WHERE id = ?", order_id)
