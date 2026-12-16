from utils import validators


def login_body(data):
    return validators.require(data.get("email"), "email"), validators.require(data.get("password"), "password")


def order_body(data):
    return validators.require(data.get("items"), "items")
