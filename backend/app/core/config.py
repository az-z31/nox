from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Nox Books Platform"
    env: str = "dev"
    api_prefix: str = "/api/v1"

    database_url: str = "sqlite:///./nox.db"
    redis_url: str = "redis://localhost:6379/0"

    jwt_secret: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 30

    openlibrary_base: str = "https://openlibrary.org"
    google_books_base: str = "https://www.googleapis.com/books/v1"

    plugin_timeout_seconds: float = 4.0
    plugin_max_response_bytes: int = 600000

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()
