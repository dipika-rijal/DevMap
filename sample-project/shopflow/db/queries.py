from . import connection


def one(sql, *args):
    return connection.get().execute(sql, args).fetchone()


def many(sql, *args):
    return connection.get().execute(sql, args).fetchall()


def run(sql, *args):
    cur = connection.get().execute(sql, args)
    connection.get().commit()
    return cur.lastrowid
