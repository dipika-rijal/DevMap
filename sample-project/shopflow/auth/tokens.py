import time

from config import settings


def make_token(user_id):
    expires = int(time.time()) + settings.TOKEN_MINUTES * 60
    return f"{user_id}.{expires}"


def read_token(token):
    user_id, expires = token.split(".")
    if int(expires) < time.time():
        return None
    return int(user_id)
