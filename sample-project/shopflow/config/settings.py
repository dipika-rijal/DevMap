import os

ENV = os.getenv("SHOP_ENV", "development")
DATABASE_URL = os.getenv("DATABASE_URL", "shop.db")
SECRET_KEY = os.getenv("SECRET_KEY", "change-me")
TOKEN_MINUTES = 30
