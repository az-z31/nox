from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_user_optional
from app.db.models import User
from app.db.session import get_db
from app.services.catalog import book_detail, discovery_rails, search_books
from app.services.plugin_manager import resolve_meta_overrides, resolve_sources

router = APIRouter(prefix="/books", tags=["books"])


@router.get("/search")
async def search(
    q: str = Query(min_length=1),
    page: int = 1,
    db: Session = Depends(get_db),
):
    return await search_books(db, q, page)


@router.get("/home")
async def home():
    return await discovery_rails()


@router.get("/{book_key:path}")
async def detail(
    book_key: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    book = await book_detail(db, book_key)
    user_id = current_user.id if current_user else None
    sources = await resolve_sources(db, book_key, user_id=user_id)
    plugin_meta = await resolve_meta_overrides(db, book_key, user_id=user_id)
    return {"book": book, "plugin_meta": plugin_meta, "sources": sources}
