from pydantic import BaseModel, EmailStr, Field


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class BookSummary(BaseModel):
    book_key: str
    title: str
    author: str = ""
    description: str = ""
    subjects: list[str] = []
    cover_url: str = ""
    publication_date: str = ""
    rating: float = 0.0


class BookDetail(BookSummary):
    related: list[BookSummary] = []
    plugin_sources: list[dict] = []


class LibraryMutation(BaseModel):
    book_key: str
    status: str


class ProgressUpdate(BaseModel):
    book_key: str
    progress_percent: float = Field(ge=0, le=100)
    chapter_ref: str = ""
    locator: str = ""


class PluginInstallRequest(BaseModel):
    manifest_url: str


class PluginStateRequest(BaseModel):
    plugin_id: str
    enabled: bool
