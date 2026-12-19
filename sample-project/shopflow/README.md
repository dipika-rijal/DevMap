# ShopFlow

A small online-shop backend used to try out DevMap. Plain Python, standard library only.

    python main.py          # start the app
    python scripts/seed.py  # add sample data

Layout: `api` (routes) → `auth`, `orders`, `users` → `db`, with `config` and `utils` shared.
`legacy` is old code nothing uses any more.
