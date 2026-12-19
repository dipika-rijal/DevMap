from auth import service as auth_service
from orders import service as orders_service

from . import schemas

ROUTES = {}


def route(path):
    def wrap(func):
        ROUTES[path] = func
        return func
    return wrap


@route("/login")
def login(data):
    email, password = schemas.login_body(data)
    return {"token": auth_service.sign_in(email, password)}


@route("/orders")
def create_order(data, token):
    user = auth_service.current_user(token)
    return orders_service.create_order(user.id, schemas.order_body(data))


def register_all():
    print(f"registered {len(ROUTES)} routes")
