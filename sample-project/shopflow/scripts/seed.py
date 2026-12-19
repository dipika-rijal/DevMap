from auth import service as auth_service
from config import settings
from db import connection


def seed():
    connection.connect(settings.DATABASE_URL)
    auth_service.register("sam@example.com", "Sam", "password123")
    print("seeded 1 user")


if __name__ == "__main__":
    seed()
