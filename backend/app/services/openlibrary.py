from typing import Any

import httpx

from app.core.config import get_settings

settings = get_settings()


async def search_openlibrary(query: str, page: int = 1) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            f"{settings.openlibrary_base}/search.json",
            params={"q": query, "page": page, "limit": 20},
        )
        response.raise_for_status()
        return response.json()


async def fetch_work(work_key: str) -> dict[str, Any]:
    key = work_key if work_key.startswith("/") else f"/works/{work_key}"
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(f"{settings.openlibrary_base}{key}.json")
        response.raise_for_status()
        return response.json()


async def subject_books(subject: str, limit: int = 20) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            f"{settings.openlibrary_base}/subjects/{subject}.json",
            params={"limit": limit},
        )
        response.raise_for_status()
        return response.json()


async def fetch_author(author_key: str) -> dict[str, Any]:
    key = author_key if author_key.startswith("/") else f"/authors/{author_key}"
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(f"{settings.openlibrary_base}{key}.json")
        response.raise_for_status()
        return response.json()


async def resolve_work_authors(work: dict[str, Any], limit: int = 2) -> str:
    names: list[str] = []
    author_refs = work.get("authors", [])[:limit]
    for author_ref in author_refs:
        key = (author_ref.get("author") or {}).get("key", "")
        if not key:
            continue
        try:
            author = await fetch_author(key)
            name = author.get("name", "").strip()
            if name:
                names.append(name)
        except Exception:
            continue
    return ", ".join(names)
