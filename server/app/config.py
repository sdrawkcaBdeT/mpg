from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "The Fuel Atlas"
    database_url: str = f"sqlite+aiosqlite:///{REPO_ROOT / 'data' / 'mpg.db'}"
    cors_origins: str = "http://localhost:5173,http://localhost:8000"
    static_dir: str | None = None
    data_dir: str = str(REPO_ROOT / "data" / "raw")
    workbook_filename: str = "for car use.xlsx"
    app_git_sha: str | None = None
    auto_import: bool = False
    owner_pin: str | None = None
    owner_password: str | None = None
    jwt_secret: str | None = None
    session_days: int = 90
    cookie_secure: bool = False

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def workbook_path(self) -> Path:
        return Path(self.data_dir) / self.workbook_filename

    @property
    def owner_credentials_configured(self) -> bool:
        return bool(self.owner_pin or self.owner_password)

    @property
    def auth_configured(self) -> bool:
        return bool(self.jwt_secret and self.owner_credentials_configured)


@lru_cache
def get_settings() -> Settings:
    return Settings()
