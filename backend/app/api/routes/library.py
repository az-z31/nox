from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import User, UserLibrary
from app.db.session import get_db
from app.schemas.models import LibraryMutation

router = APIRouter(prefix="/library", tags=["library"])

VALID_STATES = {"bookmarked", "reading", "completed"}


@router.get("")
def get_library(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = list(db.scalars(select(UserLibrary).where(UserLibrary.user_id == current_user.id)).all())
    return {
        "items": [
            {
                "book_key": r.book_key,
                "status": r.status,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }


@router.post("/upsert")
def upsert_library(
    payload: LibraryMutation,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.status not in VALID_STATES:
        raise HTTPException(status_code=400, detail="Invalid status")

    row = db.scalar(
        select(UserLibrary).where(
            UserLibrary.user_id == current_user.id,
            UserLibrary.book_key == payload.book_key,
            UserLibrary.status == payload.status,
        )
    )
    if not row:
        db.add(UserLibrary(user_id=current_user.id, book_key=payload.book_key, status=payload.status))
        db.commit()
    return {"ok": True}


@router.delete("/{book_key}/{status}")
def remove_library(
    book_key: str,
    status: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.execute(
        delete(UserLibrary).where(
            UserLibrary.user_id == current_user.id,
            UserLibrary.book_key == book_key,
            UserLibrary.status == status,
        )
    )
    db.commit()
    return {"ok": True}
