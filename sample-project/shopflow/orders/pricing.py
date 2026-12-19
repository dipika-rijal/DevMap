from utils import formatting

TAX_RATE = 0.2


def total_cents(items):
    subtotal = sum(i["price_cents"] * i["qty"] for i in items)
    return round(subtotal * (1 + TAX_RATE))


def describe(items):
    return f"{len(items)} items, {formatting.money(total_cents(items))}"
