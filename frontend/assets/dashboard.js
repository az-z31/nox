const API_BASE = localStorage.getItem("nox_api_base") || "http://localhost:8000/api/v1";
const TOKEN = localStorage.getItem("nox_token") || "";

const continueGrid = document.getElementById("continueGrid");
const continuePrev = document.getElementById("continuePrev");
const continueNext = document.getElementById("continueNext");
const searchGrid = document.getElementById("searchGrid");
const synopsis = document.getElementById("synopsis");
const overviewPanel = document.getElementById("overviewPanel");
const overviewBackdrop = document.getElementById("overviewBackdrop");
const closeOverviewBtn = document.getElementById("closeOverviewBtn");
const COVER_CACHE_KEY = "nox_cover_cache";

let bookMap = new Map();
let detailSeq = 0;
let coverCache = JSON.parse(localStorage.getItem(COVER_CACHE_KEY) || "{}");

function authHeaders() {
  return TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function apiGet(path) {
  const res = await fetch(`${API_BASE}${path}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`${path} failed`);
  return res.json();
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

async function hydrateGridCovers(container) {
  const nodes = [...container.querySelectorAll("[data-book]")];
  await Promise.all(
    nodes.map(async (node) => {
      const key = node.getAttribute("data-book");
      const book = bookMap.get(key);
      if (!book) return;
      await resolveBookCover(book);
      const img = node.querySelector("img");
      if (img) img.src = getBookCover(book);
    })
  );
}

function renderBookTile(book) {
  return `
    <article class="book-chip" data-book="${escapeHtml(book.book_key)}">
      <img loading="lazy" src="${getBookCover(book)}" alt="${escapeHtml(book.title)}" />
      <div class="title">${escapeHtml(book.title)}</div>
      <div class="author">${escapeHtml(book.author || "Unknown Author")}</div>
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

function renderDashboardSkeleton() {
  continueGrid.innerHTML = `<div class="skeleton-rail">${skeletonCards(6)}</div>`;
  searchGrid.innerHTML = `<div class="page-loading"><div class="loading-line short"></div><div class="skeleton-rail">${skeletonCards(7)}</div></div>`;
  continuePrev.classList.add("hidden");
  continueNext.classList.add("hidden");
}

function bindRail(grid, prev, next) {
  const update = () => {
    const max = Math.max(0, grid.scrollWidth - grid.clientWidth - 2);
    prev.classList.toggle("hidden", grid.scrollLeft <= 2);
    next.classList.toggle("hidden", grid.scrollLeft >= max);
  };
  grid.addEventListener("scroll", update, { passive: true });
  prev.addEventListener("click", () => grid.scrollBy({ left: -420, behavior: "smooth" }));
  next.addEventListener("click", () => grid.scrollBy({ left: 420, behavior: "smooth" }));
  update();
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
  const sources = payload.sources || [];
  const links = book.external_links || [];

  const sourceHtml = sources.length
    ? sources
        .map(
          (src) => `
      <div class="source-item">
        <div>
          <div><strong>${escapeHtml(src.name || "Plugin Source")}</strong></div>
          <div style="font-size:12px;color:#94a3ba">${escapeHtml((src.format || "txt").toUpperCase())}</div>
        </div>
        <a href="reader.html?book=${encodeURIComponent(book.book_key)}&format=${encodeURIComponent(src.format || "txt")}&src=${encodeURIComponent(src.url)}" target="_blank" rel="noopener noreferrer">Read via Plugin</a>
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

async function loadDashboard() {
  renderDashboardSkeleton();
  const rails = await apiGet("/books/home");
  const suggested = [...rails.recommended, ...rails.popular].slice(0, 24);
  suggested.forEach((b) => bookMap.set(b.book_key, b));
  searchGrid.innerHTML = suggested.map(renderBookTile).join("");
  attachBookHandlers(searchGrid);
  hydrateGridCovers(searchGrid).catch(() => {});

  if (!TOKEN) {
    continueGrid.innerHTML = "<div class='status-banner'>Sign in to track and resume books in Continue Reading.</div>";
    continuePrev.classList.add("hidden");
    continueNext.classList.add("hidden");
  } else {
    const cont = await apiGet("/library/continue");
    const books = await Promise.all(
      (cont.items || []).slice(0, 10).map(async (entry) => {
        try {
          const detail = await apiGet(`/books/${encodeURIComponent(entry.book_key)}`);
          return detail.book || { book_key: entry.book_key, title: entry.book_key, author: "" };
        } catch (_error) {
          return { book_key: entry.book_key, title: entry.book_key, author: "" };
        }
      })
    );
    books.forEach((b) => bookMap.set(b.book_key, b));
    continueGrid.innerHTML = books.length
      ? books.map(renderBookTile).join("")
      : "<div class='status-banner'>No active reading progress yet.</div>";
    attachBookHandlers(continueGrid);
    hydrateGridCovers(continueGrid).catch(() => {});
    if (books.length) {
      bindRail(continueGrid, continuePrev, continueNext);
    } else {
      continuePrev.classList.add("hidden");
      continueNext.classList.add("hidden");
    }
  }
}

function closeOverview() {
  overviewPanel.classList.add("closed");
  overviewBackdrop.classList.add("hidden");
}

closeOverviewBtn.addEventListener("click", closeOverview);
overviewBackdrop.addEventListener("click", closeOverview);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeOverview();
});

loadDashboard().catch(() => {
  continueGrid.innerHTML = "<div class='status-banner'>Unable to load dashboard.</div>";
  continuePrev.classList.add("hidden");
  continueNext.classList.add("hidden");
});
