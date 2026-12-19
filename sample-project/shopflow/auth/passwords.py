import hashlib

from config import settings


def hash_password(password):
    return hashlib.sha256((settings.SECRET_KEY + password).encode()).hexdigest()


def matches(password, password_hash):
    return hash_password(password) == password_hash
