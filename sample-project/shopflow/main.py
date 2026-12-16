from api import routes
from config import settings
from db import connection


def main():
    connection.connect(settings.DATABASE_URL)
    routes.register_all()
    print(f"ShopFlow running in {settings.ENV} mode")


if __name__ == "__main__":
    main()
