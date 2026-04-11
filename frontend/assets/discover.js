const API_BASE = localStorage.getItem("nox_api_base") || "http://localhost:8000/api/v1";
const TOKEN = localStorage.getItem("nox_token") || "";

const searchInput = document.getElementById("searchInput");
const searchGrid = document.getElementById("searchGrid");
const clearSearch = document.getElementById("clearSearch");
const synopsis = document.getElementById("synopsis");
const overviewPanel = document.getElementById("overviewPanel");
const overviewBackdrop = document.getElementById("overviewBackdrop");
const closeOverviewBtn = document.getElementById("closeOverviewBtn");
const COVER_CACHE_KEY = "nox_cover_cache";

let bookMap = new Map();
let searchController = null;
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

function renderDiscoverSkeleton() {
  searchGrid.innerHTML = `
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

function bindRail(row, prevBtn, nextBtn) {
  const update = () => {
    const max = Math.max(0, row.scrollWidth - row.clientWidth - 2);
    prevBtn.classList.toggle("hidden", row.scrollLeft <= 2);
    nextBtn.classList.toggle("hidden", row.scrollLeft >= max);
  };
  row.addEventListener("scroll", update, { passive: true });
  prevBtn.addEventListener("click", () => row.scrollBy({ left: -420, behavior: "smooth" }));
  nextBtn.addEventListener("click", () => row.scrollBy({ left: 420, behavior: "smooth" }));
  update();
}

function renderGenres(books) {
  const groups = new Map();
  books.forEach((book) => {
    const genre = (book.subjects && book.subjects[0]) || "General";
    const list = groups.get(genre) || [];
    list.push(book);
    groups.set(genre, list);
  });

  searchGrid.innerHTML = [...groups.entries()]
    .map(
      ([genre, items], idx) => `
      <section class="genre-section">
        <h3 class="genre-title">${escapeHtml(genre)}</h3>
        <div class="genre-rail">
          <button class="arrow-btn rail-side left" data-genre-prev="genre-${idx}" aria-label="Scroll left">&#8249;</button>
          <div class="genre-row" data-genre-row="genre-${idx}">${items.map(renderBookTile).join("")}</div>
          <button class="arrow-btn rail-side right" data-genre-next="genre-${idx}" aria-label="Scroll right">&#8250;</button>
        </div>
      </section>
    `
    )
    .join("");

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
  searchGrid.querySelectorAll("[data-genre-row]").forEach((row) => {
    const key = row.getAttribute("data-genre-row");
    const prev = searchGrid.querySelector(`[data-genre-prev="${key}"]`);
    const next = searchGrid.querySelector(`[data-genre-next="${key}"]`);
    if (prev && next) bindRail(row, prev, next);
  });
}

async function loadDiscover() {
  renderDiscoverSkeleton();
  const rails = await apiGet("/books/home");
  const books = [...rails.trending, ...rails.popular, ...rails.recommended, ...rails.new_releases].slice(0, 80);
  books.forEach((b) => bookMap.set(b.book_key, b));
  renderGenres(books);
}

async function searchBooks(query) {
  if (searchController) searchController.abort();
  if (!query.trim()) {
    await loadDiscover();
    return;
  }

  renderDiscoverSkeleton();

  searchController = new AbortController();
  const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(query.trim())}`, { signal: searchController.signal, headers: authHeaders() });
  if (!res.ok) throw new Error("search failed");
  const data = await res.json();
  const books = data.results || [];
  bookMap = new Map();
  books.forEach((b) => bookMap.set(b.book_key, b));
  renderGenres(books);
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

searchInput.addEventListener("input", (e) => {
  clearTimeout(window.__discoverSearchTimer);
  const value = e.target.value;
  window.__discoverSearchTimer = setTimeout(() => {
    searchBooks(value).catch(() => {});
  }, 320);
});

clearSearch.addEventListener("click", () => {
  searchInput.value = "";
  loadDiscover().catch(() => {});
});

loadDiscover().catch(() => {
  searchGrid.innerHTML = "<div class='status-banner'>Unable to load discover.</div>";
});
