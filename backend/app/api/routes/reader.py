from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import ReadingProgress, User
from app.db.session import get_db
from app.schemas.models import ProgressUpdate
from app.services.reader import upsert_progress

router = APIRouter(prefix="/reader", tags=["reader"])


@router.post("/progress")
def set_progress(
    payload: ProgressUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = upsert_progress(
        db,
        user_id=current_user.id,
        book_key=payload.book_key,
        progress_percent=payload.progress_percent,
        chapter_ref=payload.chapter_ref,
        locator=payload.locator,
    )
    return {
        "book_key": row.book_key,
        "progress_percent": row.progress_percent,
        "chapter_ref": row.chapter_ref,
        "locator": row.locator,
    }


@router.get("/progress/{book_key:path}")
def get_progress(
    book_key: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.scalar(
        select(ReadingProgress).where(
            ReadingProgress.user_id == current_user.id,
            ReadingProgress.book_key == book_key,
        )
    )
    if not row:
        return {"book_key": book_key, "progress_percent": 0.0, "chapter_ref": "", "locator": ""}
    return {
        "book_key": row.book_key,
        "progress_percent": row.progress_percent,
        "chapter_ref": row.chapter_ref,
        "locator": row.locator,
    }
