const API_BASE = localStorage.getItem("nox_api_base") || "http://localhost:8000/api/v1";
const TOKEN = localStorage.getItem("nox_token") || "";
const COVER_CACHE_KEY = "nox_cover_cache";

const libraryContent = document.getElementById("libraryContent");
const synopsis = document.getElementById("synopsis");
const overviewPanel = document.getElementById("overviewPanel");
const overviewBackdrop = document.getElementById("overviewBackdrop");
const closeOverviewBtn = document.getElementById("closeOverviewBtn");

let detailSeq = 0;
let bookMap = new Map();
let coverCache = JSON.parse(localStorage.getItem(COVER_CACHE_KEY) || "{}");

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function persistCoverCache() {
  localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(coverCache));
}

function getBookCover(book) {
  return book.__resolved_cover || book.cover_url || "https://placehold.co/300x450/1d2432/ffffff?text=Book";
}

async function resolveBookCover(book) {
  if (!book) return getBookCover(book || {});
  if (book.__resolved_cover) return book.__resolved_cover;
  const cacheKey = book.book_key || `${book.title || ""}|${book.author || ""}`;
  if (coverCache[cacheKey]) {
    book.__resolved_cover = coverCache[cacheKey];
    return book.__resolved_cover;
  }

  let cover = book.cover_url || "";
  if (!cover) {
    try {
      const q = `${book.title || ""} ${book.author || ""}`.trim();
      const google = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=1`);
      if (google.ok) {
        const data = await google.json();
        const thumb = (((data.items || [])[0] || {}).volumeInfo || {}).imageLinks || {};
        cover = thumb.thumbnail || thumb.smallThumbnail || "";
      }
    } catch (_error) {}
  }

  if (!cover) {
    try {
      const ol = await fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(book.title || "")}&author=${encodeURIComponent(book.author || "")}&limit=1`);
      if (ol.ok) {
        const data = await ol.json();
        const coverI = (((data.docs || [])[0] || {}).cover_i) || 0;
        if (coverI) cover = `https://covers.openlibrary.org/b/id/${coverI}-L.jpg`;
      }
    } catch (_error) {}
  }

  if (cover) {
    cover = cover.replace("http://", "https://");
    book.__resolved_cover = cover;
    coverCache[cacheKey] = cover;
    persistCoverCache();
  }
  return getBookCover(book);
}

async function apiGet(path) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {},
  });
  if (!res.ok) throw new Error(`${path} failed`);
  return res.json();
}

function renderBookTile(book) {
  const status = book.__status ? `<span class="status">${escapeHtml(book.__status)}</span>` : "";
  return `
    <article class="book-chip" data-book="${escapeHtml(book.book_key)}">
      <img loading="lazy" src="${getBookCover(book)}" alt="${escapeHtml(book.title)}" />
      <div class="title">${escapeHtml(book.title)}</div>
      <div class="author">${escapeHtml(book.author || "Unknown Author")}</div>
      ${status}
    </article>
  `;
}

function skeletonCards(count = 8) {
  return Array.from({ length: count })
    .map(
      () => `
      <div class="skeleton-card">
        <div class="skeleton-cover"></div>
        <div class="skeleton-title"></div>
        <div class="skeleton-sub"></div>
      </div>
    `
    )
    .join("");
}

function renderLibrarySkeleton() {
  libraryContent.innerHTML = `
    <div class="page-loading">
      <div class="loading-line short"></div>
      <div class="skeleton-rail">${skeletonCards(7)}</div>
      <div class="loading-line short"></div>
      <div class="skeleton-rail">${skeletonCards(7)}</div>
    </div>
  `;
}

function renderLoading(book) {
  synopsis.innerHTML = `
    <div class="overview-head">
      <img class="overview-cover" src="${getBookCover(book)}" alt="${escapeHtml(book.title)}" />
      <div>
        <div class="status-banner">Loading metadata...</div>
        <h3 style="margin:0 0 6px">${escapeHtml(book.title)}</h3>
        <div style="color:#94a3ba;font-size:13px">${escapeHtml(book.author || "Unknown Author")}</div>
      </div>
    </div>
    <div class="loading-line wide"></div>
    <div style="height:8px"></div>
    <div class="loading-line wide"></div>
    <div style="height:8px"></div>
    <div class="loading-line mid"></div>
  `;
  overviewPanel.classList.remove("closed");
  overviewBackdrop.classList.remove("hidden");
}

function renderOverview(payload, fallback) {
  const book = { ...fallback, ...(payload.book || {}) };
  const links = book.external_links || [];
  const sources = payload.sources || [];

  const sourceHtml = sources.length
    ? sources
        .map(
          (src) => `
      <div class="source-item">
        <div><strong>${escapeHtml(src.name || "Plugin Source")}</strong></div>
        <a href="../reader.html?book=${encodeURIComponent(book.book_key)}&format=${encodeURIComponent(src.format || "txt")}&src=${encodeURIComponent(src.url)}" target="_blank" rel="noopener noreferrer">Read via Plugin</a>
      </div>
    `
        )
        .join("")
    : `<div class="source-item"><div><strong>Reader unavailable</strong></div></div>`;

  synopsis.innerHTML = `
    <div class="overview-head">
      <img class="overview-cover" src="${getBookCover(book)}" alt="${escapeHtml(book.title || "Book")}" />
      <div>
        <h3 style="margin:0 0 6px">${escapeHtml(book.title || "Untitled")}</h3>
        <div style="color:#94a3ba;font-size:13px">${escapeHtml(book.author || "Unknown Author")}</div>
      </div>
    </div>
    <p>${escapeHtml(book.description || "No description available.")}</p>
    <div class="source-list">${sourceHtml}</div>
    <div class="external-links">${links
      .map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label || "External")}</a>`)
      .join("")}</div>
  `;
}

function attachBookHandlers(container) {
  container.querySelectorAll("[data-book]").forEach((node) => {
    node.addEventListener("click", async () => {
      const key = node.getAttribute("data-book");
      const book = bookMap.get(key);
      if (!book) return;
      const seq = ++detailSeq;
      resolveBookCover(book).then(() => {
        if (seq !== detailSeq) return;
        const cover = synopsis.querySelector(".overview-cover");
        if (cover) cover.src = getBookCover(book);
      });
      renderLoading(book);
      try {
        const payload = await apiGet(`/books/${encodeURIComponent(book.book_key)}`);
        if (seq !== detailSeq) return;
        renderOverview(payload, book);
      } catch (_error) {
        if (seq !== detailSeq) return;
        renderOverview({ book, sources: [] }, book);
      }
    });
  });
}

function uploadPanelTemplate() {
  return `
    <div class="upload-bar">
      <input id="uploadFileInput" type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" />
      <button id="uploadFileBtn" class="action-btn">Upload to Library</button>
    </div>
    <div id="uploadList"></div>
  `;
}

function closeOverview() {
  overviewPanel.classList.add("closed");
  overviewBackdrop.classList.add("hidden");
}

async function loadLibrary() {
  renderLibrarySkeleton();
  if (!TOKEN) {
    libraryContent.innerHTML = "<div class='status-banner'>Library requires sign-in. Use auth flow from your API client first to set nox_token.</div>";
    return;
  }

  const [library, uploads] = await Promise.all([apiGet("/library"), apiGet("/library/uploads")]);

  const statusByBook = new Map();
  (library.items || []).forEach((item) => {
    const statuses = statusByBook.get(item.book_key) || [];
    statuses.push(item.status);
    statusByBook.set(item.book_key, statuses);
  });

  const keys = [...statusByBook.keys()].slice(0, 40);
  const books = await Promise.all(
    keys.map(async (key) => {
      try {
        const payload = await apiGet(`/books/${encodeURIComponent(key)}`);
        const book = payload.book || { book_key: key, title: key, author: "" };
        book.__status = (statusByBook.get(key) || []).join(", ");
        return book;
      } catch (_error) {
        return { book_key: key, title: key, author: "", __status: (statusByBook.get(key) || []).join(", ") };
      }
    })
  );

  books.forEach((b) => bookMap.set(b.book_key, b));
  const savedHtml = books.length
    ? `<div class="status-banner">Saved Books</div><div id="searchGrid">${books.map(renderBookTile).join("")}</div>`
    : "<div class='status-banner'>No saved books yet.</div>";

  libraryContent.innerHTML = `${savedHtml}<div style="margin-top:12px"><div class='status-banner'>Uploaded Documents</div>${uploadPanelTemplate()}</div>`;

  const searchGrid = document.getElementById("searchGrid");
  if (searchGrid) {
    attachBookHandlers(searchGrid);
    searchGrid.querySelectorAll("[data-book]").forEach((node) => {
      const key = node.getAttribute("data-book");
      const book = bookMap.get(key);
      if (!book) return;
      resolveBookCover(book).then(() => {
        const img = node.querySelector("img");
        if (img) img.src = getBookCover(book);
      });
    });
  }

  const uploadList = document.getElementById("uploadList");
  const uploadFileInput = document.getElementById("uploadFileInput");
  const uploadFileBtn = document.getElementById("uploadFileBtn");

  function renderUploads() {
    const list = uploads.items || [];
    if (!list.length) {
      uploadList.innerHTML = "<div class='status-banner'>No uploaded files yet.</div>";
      return;
    }
    uploadList.innerHTML = list
      .map(
        (item) => `
      <div class="upload-item" data-upload-id="${item.id}">
        <div><strong>${escapeHtml(item.title || item.file_name)}</strong></div>
        <div style="font-size:12px;color:#94a3ba">${escapeHtml(item.author || "Unknown author")} • ${escapeHtml(item.file_type.toUpperCase())}</div>
        <div class="row">
          <input data-upload-field="title" value="${escapeHtml(item.title || "")}" placeholder="Title" />
          <input data-upload-field="author" value="${escapeHtml(item.author || "")}" placeholder="Author" />
          <button class="action-btn" data-upload-action="rename" data-upload-id="${item.id}">Save Name</button>
          <a class="action-btn" style="text-decoration:none" target="_blank" rel="noopener noreferrer" href="${API_BASE}/library/uploads/${item.id}/file">Open File</a>
        </div>
      </div>
    `
      )
      .join("");
  }

  renderUploads();

  uploadFileBtn.addEventListener("click", async () => {
    const file = uploadFileInput.files && uploadFileInput.files[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`${API_BASE}/library/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: form,
    });
    if (!response.ok) {
      alert("Upload failed.");
      return;
    }
    const created = await response.json();
    uploads.items = [created, ...(uploads.items || [])];
    renderUploads();
    uploadFileInput.value = "";
  });

  uploadList.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.getAttribute("data-upload-action") !== "rename") return;

    const uploadId = Number(target.getAttribute("data-upload-id"));
    const root = target.closest(".upload-item");
    if (!root) return;
    const titleInput = root.querySelector("input[data-upload-field='title']");
    const authorInput = root.querySelector("input[data-upload-field='author']");

    const response = await fetch(`${API_BASE}/library/uploads/${uploadId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({
        title: titleInput ? titleInput.value : "",
        author: authorInput ? authorInput.value : "",
      }),
    });
    if (!response.ok) {
      alert("Rename failed");
      return;
    }

    const item = (uploads.items || []).find((x) => x.id === uploadId);
    if (item) {
      item.title = titleInput ? titleInput.value : item.title;
      item.author = authorInput ? authorInput.value : item.author;
    }
    renderUploads();
  });
}

closeOverviewBtn.addEventListener("click", closeOverview);
overviewBackdrop.addEventListener("click", closeOverview);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeOverview();
});

loadLibrary().catch(() => {
  libraryContent.innerHTML = "<div class='status-banner'>Unable to load library.</div>";
});
