from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # SQLite for a zero-setup local run; production sets a Postgres URL.
    database_url: str = "sqlite:///./fergie.db"
    jwt_secret: str = "change-me"
    jwt_expire_minutes: int = 60 * 24
    cors_origins: str = "http://localhost:3000"
    town_timezone: str = "America/Toronto"

    # Spur AI (OpenAI-compatible). Never commit the key.
    spur_api_key: str = ""
    spur_base_url: str = "https://ai.spuric.com/v1"
    spur_model: str = ""
    # Spur's models reason before answering. "low" keeps a call near a second; empty leaves the model's default.
    spur_reasoning_effort: str = "low"

    # The website's address, for links the API hands out (the QR code on a wallet pass).
    # Empty means the first CORS origin, which is the website.
    site_url: str = ""
    # Google Wallet (app/services/wallet.py): the issuer ID from the Google Pay & Wallet Console, and
    # a Google Cloud service account's JSON key, pasted whole. Never commit either. Without both,
    # tickets just don't offer Google Wallet.
    google_wallet_issuer_id: str = ""
    google_wallet_service_account: str = ""

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, url: str) -> str:
        """Hosts hand out postgres:// or postgresql://; we install the psycopg 3 driver."""
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url


settings = Settings()
