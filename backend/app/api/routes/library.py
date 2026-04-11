from pathlib import Path
from uuid import uuid4

from ebooklib import epub
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from pypdf import PdfReader
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from starlette.responses import FileResponse

from app.api.deps import get_current_user
from app.db.models import ReadingProgress, UploadedDocument, User, UserLibrary
from app.db.session import get_db
from app.schemas.models import LibraryMutation

router = APIRouter(prefix="/library", tags=["library"])

VALID_STATES = {"bookmarked", "reading", "completed"}
UPLOAD_ROOT = Path("storage/uploads")
UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)


class UploadRenamePayload(BaseModel):
    title: str
    author: str = ""


def _safe_stem(name: str) -> str:
    return Path(name).stem.strip() or "Untitled"


def _extract_pdf_metadata(path: Path) -> tuple[str, str, bool]:
    try:
        reader = PdfReader(str(path))
        md = reader.metadata or {}
        title = (md.get("/Title") or "").strip()
        author = (md.get("/Author") or "").strip()
        if title:
            return title, author, True
    except Exception:
        pass
    return _safe_stem(path.name), "", False


def _extract_epub_metadata(path: Path) -> tuple[str, str, bool]:
    try:
        book = epub.read_epub(str(path))
        title_items = book.get_metadata("DC", "title")
        creator_items = book.get_metadata("DC", "creator")
        title = (title_items[0][0] if title_items else "").strip()
        author = (creator_items[0][0] if creator_items else "").strip()
        if title:
            return title, author, True
    except Exception:
        pass
    return _safe_stem(path.name), "", False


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


@router.get("/continue")
def get_continue_reading(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = list(
        db.scalars(
            select(ReadingProgress)
            .where(ReadingProgress.user_id == current_user.id)
            .where(ReadingProgress.progress_percent > 0)
            .where(ReadingProgress.progress_percent < 100)
            .order_by(ReadingProgress.updated_at.desc())
            .limit(20)
        ).all()
    )
    return {
        "items": [
            {
                "book_key": r.book_key,
                "progress_percent": r.progress_percent,
                "chapter_ref": r.chapter_ref,
                "updated_at": r.updated_at,
            }
            for r in rows
        ]
    }


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".pdf", ".epub"}:
        raise HTTPException(status_code=400, detail="Only PDF and EPUB are supported")

    user_dir = UPLOAD_ROOT / str(current_user.id)
    user_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid4().hex}{ext}"
    target = user_dir / stored_name

    with target.open("wb") as f:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)

    if ext == ".pdf":
        title, author, inferred = _extract_pdf_metadata(target)
        file_type = "pdf"
    else:
        title, author, inferred = _extract_epub_metadata(target)
        file_type = "epub"

    row = UploadedDocument(
        user_id=current_user.id,
        file_name=file.filename or target.name,
        stored_path=str(target.as_posix()),
        file_type=file_type,
        title=title,
        author=author,
        inferred_from_metadata=inferred,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "title": row.title,
        "author": row.author,
        "file_type": row.file_type,
        "file_name": row.file_name,
        "inferred_from_metadata": row.inferred_from_metadata,
    }


@router.get("/uploads")
def list_uploads(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = list(
        db.scalars(
            select(UploadedDocument)
            .where(UploadedDocument.user_id == current_user.id)
            .order_by(UploadedDocument.created_at.desc())
        ).all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "title": r.title,
                "author": r.author,
                "file_type": r.file_type,
                "file_name": r.file_name,
                "inferred_from_metadata": r.inferred_from_metadata,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }


@router.patch("/uploads/{upload_id}")
def rename_upload(
    upload_id: int,
    payload: UploadRenamePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.scalar(
        select(UploadedDocument).where(UploadedDocument.id == upload_id, UploadedDocument.user_id == current_user.id)
    )
    if not row:
        raise HTTPException(status_code=404, detail="Upload not found")

    row.title = payload.title.strip() or row.title
    row.author = payload.author.strip()
    db.commit()
    return {"ok": True}


@router.get("/uploads/{upload_id}/file")
def get_upload_file(
    upload_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.scalar(
        select(UploadedDocument).where(UploadedDocument.id == upload_id, UploadedDocument.user_id == current_user.id)
    )
    if not row:
        raise HTTPException(status_code=404, detail="Upload not found")

    file_path = Path(row.stored_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File missing on server")

    media_type = "application/pdf" if row.file_type == "pdf" else "application/epub+zip"
    return FileResponse(path=str(file_path), filename=row.file_name, media_type=media_type)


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
