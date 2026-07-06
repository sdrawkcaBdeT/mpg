from fastapi import APIRouter

from app.config import get_settings
from app.database import check_database_connection

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    await check_database_connection()
    settings = get_settings()
    return {"status": "ok", "app": settings.app_name, "git_sha": settings.app_git_sha}
