from typing import Any
from urllib.parse import urlparse

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import InstalledPlugin, UserPluginState

settings = get_settings()


REQUIRED_MANIFEST_FIELDS = {"id", "name", "version", "description", "resources", "types"}


def _validate_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Only http and https plugin URLs are allowed")
    if not parsed.netloc:
        raise ValueError("Plugin URL is invalid")


def validate_manifest(manifest: dict[str, Any]) -> None:
    missing = REQUIRED_MANIFEST_FIELDS.difference(manifest.keys())
    if missing:
        raise ValueError(f"Manifest missing fields: {', '.join(sorted(missing))}")


async def fetch_manifest(manifest_url: str) -> dict[str, Any]:
    _validate_url(manifest_url)
    async with httpx.AsyncClient(timeout=settings.plugin_timeout_seconds) as client:
        response = await client.get(manifest_url)
        response.raise_for_status()
        if int(response.headers.get("content-length", 0)) > settings.plugin_max_response_bytes:
            raise ValueError("Manifest too large")
        manifest = response.json()
    validate_manifest(manifest)
    return manifest


async def install_plugin(db: Session, manifest_url: str) -> InstalledPlugin:
    manifest = await fetch_manifest(manifest_url)
    base_url = manifest_url.rsplit("/", 1)[0]
    plugin = db.scalar(select(InstalledPlugin).where(InstalledPlugin.plugin_id == manifest["id"]))
    if plugin:
        plugin.name = manifest["name"]
        plugin.version = manifest["version"]
        plugin.base_url = base_url
        plugin.manifest_url = manifest_url
        plugin.manifest = manifest
    else:
        plugin = InstalledPlugin(
            plugin_id=manifest["id"],
            name=manifest["name"],
            version=manifest["version"],
            base_url=base_url,
            manifest_url=manifest_url,
            manifest=manifest,
            enabled_globally=True,
        )
        db.add(plugin)
    db.commit()
    db.refresh(plugin)
    return plugin


def set_user_plugin_state(db: Session, user_id: int, plugin_id: str, enabled: bool) -> None:
    state = db.scalar(
        select(UserPluginState).where(UserPluginState.user_id == user_id, UserPluginState.plugin_id == plugin_id)
    )
    if state:
        state.enabled = enabled
    else:
        state = UserPluginState(user_id=user_id, plugin_id=plugin_id, enabled=enabled)
        db.add(state)
    db.commit()


async def _plugin_request(plugin: InstalledPlugin, path: str, payload: dict[str, Any]) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=settings.plugin_timeout_seconds) as client:
        response = await client.post(f"{plugin.base_url}/{path.lstrip('/')}", json=payload)
        response.raise_for_status()
        return response.json()


async def get_user_enabled_plugins(db: Session, user_id: int | None = None) -> list[InstalledPlugin]:
    plugins = list(db.scalars(select(InstalledPlugin).where(InstalledPlugin.enabled_globally.is_(True))).all())
    if user_id is None:
        return plugins

    states = list(db.scalars(select(UserPluginState).where(UserPluginState.user_id == user_id)).all())
    per_user = {s.plugin_id: s.enabled for s in states}
    return [p for p in plugins if per_user.get(p.plugin_id, True)]


async def resolve_sources(db: Session, book_key: str, user_id: int | None = None) -> list[dict[str, Any]]:
    plugins = await get_user_enabled_plugins(db, user_id=user_id)
    sources: list[dict[str, Any]] = []
    for plugin in plugins:
        try:
            payload = await _plugin_request(plugin, "sources", {"id": book_key, "type": "book"})
            for item in payload.get("sources", []):
                item["plugin_id"] = plugin.plugin_id
                sources.append(item)
        except Exception:
            continue
    return sources


async def resolve_meta_overrides(db: Session, book_key: str, user_id: int | None = None) -> list[dict[str, Any]]:
    plugins = await get_user_enabled_plugins(db, user_id=user_id)
    addons: list[dict[str, Any]] = []
    for plugin in plugins:
        try:
            payload = await _plugin_request(plugin, "meta", {"id": book_key, "type": "book"})
            if payload.get("meta"):
                addons.append({"plugin_id": plugin.plugin_id, "meta": payload["meta"]})
        except Exception:
            continue
    return addons
