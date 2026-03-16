from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import InstalledPlugin, User
from app.db.session import get_db
from app.schemas.models import PluginInstallRequest, PluginStateRequest
from app.services.plugin_manager import install_plugin, set_user_plugin_state

router = APIRouter(prefix="/plugins", tags=["plugins"])


@router.get("")
def list_plugins(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    plugins = list(db.scalars(select(InstalledPlugin)).all())
    return {
        "items": [
            {
                "plugin_id": p.plugin_id,
                "name": p.name,
                "version": p.version,
                "base_url": p.base_url,
                "enabled_globally": p.enabled_globally,
            }
            for p in plugins
        ]
    }


@router.post("/install")
async def install(
    payload: PluginInstallRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    plugin = await install_plugin(db, payload.manifest_url)
    return {
        "plugin_id": plugin.plugin_id,
        "name": plugin.name,
        "version": plugin.version,
    }


@router.post("/state")
def set_state(
    payload: PluginStateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    set_user_plugin_state(db, user_id=current_user.id, plugin_id=payload.plugin_id, enabled=payload.enabled)
    return {"ok": True}
