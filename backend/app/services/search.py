from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db.models import BookCache


def search_local_cache(db: Session, q: str, limit: int = 20):
    pattern = f"%{q}%"
    stmt = select(BookCache).where(
        or_(
            BookCache.title.ilike(pattern),
            BookCache.author.ilike(pattern),
            BookCache.book_key.ilike(pattern),
            BookCache.description.ilike(pattern),
        )
    ).limit(limit)
    return list(db.scalars(stmt).all())
