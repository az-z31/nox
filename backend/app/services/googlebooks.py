from typing import Any

import httpx

from app.core.config import get_settings

settings = get_settings()


async def search_google_books(query: str, start_index: int = 0) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(
            f"{settings.google_books_base}/volumes",
            params={"q": query, "startIndex": start_index, "maxResults": 20},
        )
        response.raise_for_status()
        return response.json()


async def fetch_google_volume(volume_id: str) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.get(f"{settings.google_books_base}/volumes/{volume_id}")
        response.raise_for_status()
        return response.json()
