from fastapi import FastAPI

app = FastAPI(title="Example Book Plugin")


@app.get("/manifest.json")
def manifest():
    return {
        "id": "plugin.example.books",
        "name": "Example Book Source",
        "version": "1.0.0",
        "description": "Provides readable and downloadable book files",
        "resources": ["catalog", "meta", "sources"],
        "types": ["book"],
        "idPrefixes": ["/works/", "google:"],
    }


@app.post("/catalog")
def catalog(payload: dict):
    return {
        "metas": [
            {
                "id": "/works/OL45804W",
                "type": "book",
                "name": "The Psychology of Money",
                "poster": "https://covers.openlibrary.org/b/id/10523338-L.jpg",
            }
        ]
    }


@app.post("/meta")
def meta(payload: dict):
    return {
        "meta": {
            "id": payload.get("id"),
            "type": "book",
            "name": "Plugin Enhanced Metadata",
            "description": "This metadata override is returned from the sample plugin.",
            "genres": ["Finance", "Self-help"],
        }
    }


@app.post("/sources")
def sources(payload: dict):
    return {
        "sources": [
            {
                "name": "Project Gutenberg Mirror",
                "format": "epub",
                "url": "https://www.gutenberg.org/ebooks/1342.epub.images",
                "readable": True,
                "downloadable": True,
            },
            {
                "name": "Public PDF",
                "format": "pdf",
                "url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                "readable": True,
                "downloadable": True,
            }
        ]
    }
