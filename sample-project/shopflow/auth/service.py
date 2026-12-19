from users import store

from . import passwords, tokens


def register(email, name, password):
    return store.create(email, name, passwords.hash_password(password))


def sign_in(email, password):
    user = store.find_by_email(email)
    if user is None or not passwords.matches(password, user.password_hash):
        raise PermissionError("wrong email or password")
    return tokens.make_token(user.id)


def current_user(token):
    user_id = tokens.read_token(token)
    return store.get(user_id) if user_id else None
