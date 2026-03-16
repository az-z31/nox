from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import BookCache
from app.services import googlebooks, openlibrary
from app.services.cache import cache


def _cover_from_ol(cover_i: int | None) -> str:
    if not cover_i:
        return ""
    return f"https://covers.openlibrary.org/b/id/{cover_i}-L.jpg"


def _openlibrary_links(book_key: str, title: str) -> list[dict[str, str]]:
    q = title.replace(" ", "+") if title else "book"
    return [
        {"label": "Open Library", "url": f"https://openlibrary.org{book_key}", "kind": "read"},
        {"label": "Google Books", "url": f"https://books.google.com/books?q={q}", "kind": "buy"},
    ]


def _google_links(volume_id: str, info: dict[str, Any], title: str) -> list[dict[str, str]]:
    links: list[dict[str, str]] = []
    if info.get("previewLink"):
        links.append({"label": "Preview", "url": info["previewLink"], "kind": "read"})
    if info.get("infoLink"):
        links.append({"label": "Google Books", "url": info["infoLink"], "kind": "buy"})
    if not links:
        q = title.replace(" ", "+") if title else volume_id
        links.append({"label": "Google Books", "url": f"https://books.google.com/books?q={q}", "kind": "buy"})
    return links


def normalize_openlibrary_doc(doc: dict[str, Any]) -> dict[str, Any]:
    key = doc.get("key", "")
    title = doc.get("title", "Untitled")
    return {
        "book_key": key,
        "title": title,
        "author": ", ".join(doc.get("author_name", [])[:3]),
        "description": "",
        "subjects": doc.get("subject", [])[:10],
        "cover_url": _cover_from_ol(doc.get("cover_i")),
        "publication_date": str(doc.get("first_publish_year", "")),
        "rating": 0.0,
        "external_links": _openlibrary_links(key, title),
    }


def normalize_google_item(item: dict[str, Any]) -> dict[str, Any]:
    info = item.get("volumeInfo", {})
    volume_id = item.get("id", "")
    title = info.get("title", "Untitled")
    return {
        "book_key": f"google:{volume_id}",
        "title": title,
        "author": ", ".join(info.get("authors", [])[:3]),
        "description": info.get("description", ""),
        "subjects": info.get("categories", [])[:10],
        "cover_url": info.get("imageLinks", {}).get("thumbnail", ""),
        "publication_date": info.get("publishedDate", ""),
        "rating": float(info.get("averageRating", 0.0) or 0.0),
        "external_links": _google_links(volume_id, info, title),
    }


async def search_books(db: Session, query: str, page: int = 1) -> dict[str, Any]:
    cache_key = f"search:{query}:{page}"
    cached = cache.get_json(cache_key)
    if cached:
        return cached

    ol_data = await openlibrary.search_openlibrary(query=query, page=page)
    docs = ol_data.get("docs", [])

    results: list[dict[str, Any]] = [normalize_openlibrary_doc(doc) for doc in docs]
    if not results:
        gb = await googlebooks.search_google_books(query, start_index=(page - 1) * 20)
        results = [normalize_google_item(item) for item in gb.get("items", [])]

    payload = {"results": results, "total": len(results), "page": page}
    cache.set_json(cache_key, payload, ex=180)
    return payload


async def book_detail(db: Session, book_key: str) -> dict[str, Any]:
    row = db.scalar(select(BookCache).where(BookCache.book_key == book_key))
    if row and row.author:
        return {
            "book_key": row.book_key,
            "title": row.title,
            "author": row.author,
            "description": row.description,
            "subjects": row.subjects or [],
            "cover_url": row.cover_url,
            "publication_date": row.publication_date,
            "rating": row.rating,
            "external_links": (row.raw_metadata or {}).get("external_links", _openlibrary_links(row.book_key, row.title)),
        }

    if book_key.startswith("google:"):
        volume = await googlebooks.fetch_google_volume(book_key.split(":", 1)[1])
        detail = normalize_google_item(volume)
    else:
        work = await openlibrary.fetch_work(book_key)
        resolved_author = await openlibrary.resolve_work_authors(work)
        if not resolved_author:
            try:
                fallback = await openlibrary.search_openlibrary(work.get("title", ""), page=1)
                docs = fallback.get("docs", [])
                if docs:
                    resolved_author = ", ".join((docs[0].get("author_name") or [])[:2])
            except Exception:
                resolved_author = ""
        desc = work.get("description", "")
        if isinstance(desc, dict):
            desc = desc.get("value", "")
        detail = {
            "book_key": work.get("key", book_key),
            "title": work.get("title", "Untitled"),
            "author": resolved_author,
            "description": desc,
            "subjects": work.get("subjects", [])[:12],
            "cover_url": "",
            "publication_date": str(work.get("created", {}).get("value", ""))[:10],
            "rating": 0.0,
            "external_links": _openlibrary_links(work.get("key", book_key), work.get("title", "Untitled")),
        }

    if row:
        row.title = detail["title"]
        row.author = detail["author"]
        row.description = detail["description"]
        row.subjects = detail["subjects"]
        row.cover_url = detail["cover_url"]
        row.publication_date = detail["publication_date"]
        row.raw_metadata = detail
        row.rating = detail["rating"]
    else:
        db.add(
            BookCache(
                book_key=detail["book_key"],
                title=detail["title"],
                author=detail["author"],
                description=detail["description"],
                subjects=detail["subjects"],
                cover_url=detail["cover_url"],
                publication_date=detail["publication_date"],
                raw_metadata=detail,
                rating=detail["rating"],
            )
        )
    db.commit()
    return detail


async def discovery_rails() -> dict[str, Any]:
    subjects = {
        "trending": "popular",
        "popular": "fiction",
        "recommended": "classic",
        "new_releases": "science",
    }
    payload: dict[str, Any] = {}
    for rail, subject in subjects.items():
        cache_key = f"rail:{rail}:{subject}"
        cached = cache.get_json(cache_key)
        if cached:
            payload[rail] = cached.get("items", [])
            continue
        data = await openlibrary.subject_books(subject, limit=12)
        works = data.get("works", [])
        items = [
            {
                "book_key": w.get("key", ""),
                "title": w.get("title", "Untitled"),
                "author": ", ".join([a.get("name", "") for a in w.get("authors", [])][:2]),
                "description": "",
                "subjects": [subject],
                "cover_url": _cover_from_ol(w.get("cover_id")),
                "publication_date": "",
                "rating": 0.0,
                "external_links": _openlibrary_links(w.get("key", ""), w.get("title", "Untitled")),
            }
            for w in works
        ]
        payload[rail] = items
        cache.set_json(cache_key, {"items": items}, ex=600)
    return payload
