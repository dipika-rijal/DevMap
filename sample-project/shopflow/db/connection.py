import sqlite3

_connection = None


def connect(url):
    global _connection
    _connection = sqlite3.connect(url)
    _connection.row_factory = sqlite3.Row
    return _connection


def get():
    if _connection is None:
        raise RuntimeError("Call connect() first")
    return _connection
