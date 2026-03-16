from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ReadingHistory, ReadingProgress


def upsert_progress(
    db: Session,
    user_id: int,
    book_key: str,
    progress_percent: float,
    chapter_ref: str,
    locator: str,
) -> ReadingProgress:
    row = db.scalar(
        select(ReadingProgress).where(ReadingProgress.user_id == user_id, ReadingProgress.book_key == book_key)
    )
    if row:
        row.progress_percent = progress_percent
        row.chapter_ref = chapter_ref
        row.locator = locator
    else:
        row = ReadingProgress(
            user_id=user_id,
            book_key=book_key,
            progress_percent=progress_percent,
            chapter_ref=chapter_ref,
            locator=locator,
        )
        db.add(row)

    db.add(ReadingHistory(user_id=user_id, book_key=book_key))
    db.commit()
    db.refresh(row)
    return row
