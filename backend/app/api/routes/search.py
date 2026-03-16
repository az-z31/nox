from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.services.catalog import search_books
from app.services.search import search_local_cache

router = APIRouter(prefix="/search", tags=["search"])


@router.get("")
async def search_all(
    q: str = Query(min_length=1),
    page: int = 1,
    db: Session = Depends(get_db),
):
    local = search_local_cache(db, q)
    remote = await search_books(db, q, page)
    merged = [
        {
            "book_key": b.book_key,
            "title": b.title,
            "author": b.author,
            "rating": b.rating,
            "cover_url": b.cover_url,
        }
        for b in local
    ]
    seen = {m["book_key"] for m in merged}
    for item in remote.get("results", []):
        if item["book_key"] not in seen:
            merged.append(
                {
                    "book_key": item["book_key"],
                    "title": item["title"],
                    "author": item["author"],
                    "rating": item["rating"],
                    "cover_url": item["cover_url"],
                }
            )
    return {"results": merged[:20], "total": len(merged)}
