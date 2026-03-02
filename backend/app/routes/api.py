from fastapi import APIRouter
from app.routes import check, analyze

router = APIRouter()

router.include_router(check.router,   prefix="/api", tags=["Detection"])
router.include_router(analyze.router, prefix="/api", tags=["Async Analysis"])
