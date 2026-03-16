from fastapi import APIRouter

from app.api.routes import auth, books, library, plugins, reader, search

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(books.router)
api_router.include_router(search.router)
api_router.include_router(library.router)
api_router.include_router(reader.router)
api_router.include_router(plugins.router)
