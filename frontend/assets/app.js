const API_BASE = localStorage.getItem("nox_api_base") || "http://localhost:8000/api/v1";
const AUTH_TOKEN_KEY = "nox_token";
const DETAIL_CACHE_KEY = "nox_detail_cache";

const continueGrid = document.getElementById("continueGrid");
const searchSection = document.getElementById("searchSection");
const searchSectionTitle = document.getElementById("searchSectionTitle");
const searchGrid = document.getElementById("searchGrid");
const clearSearch = document.getElementById("clearSearch");
const continueTitle = document.querySelector(".continue-reading h2");
const selectedBook = document.getElementById("selectedBook");
const quickList = document.getElementById("quickList");
const synopsis = document.getElementById("synopsis");
const searchInput = document.getElementById("searchInput");
const accountBtn = document.getElementById("accountBtn");

let homeBooks = [];
let searchBooks = [];
let bookMap = new Map();
let selected = null;
let homeRails = null;
let detailCache = new Map(Object.entries(JSON.parse(localStorage.getItem(DETAIL_CACHE_KEY) || "{}")));
let searchController = null;

function persistDetailCache() {
  const data = Object.fromEntries(detailCache.entries());
  localStorage.setItem(DETAIL_CACHE_KEY, JSON.stringify(data));
}

async function apiGet(path, token = "") {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  return response.json();
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderBookTile(book) {
  const status = book.__status ? `<span class="status">${book.__status}</span>` : "";
  return `
    <article class="book-chip" data-book="${book.book_key}">
      <img loading="lazy" src="${book.cover_url || "https://placehold.co/300x450/1d2432/ffffff?text=Book"}" alt="${book.title}" />
      <div class="title">${book.title}</div>
      <div class="author">${book.author || "Unknown Author"}</div>
      ${status}
    </article>
  `;
}

function renderQuickItem(book) {
  return `
    <article class="quick-item" data-book="${book.book_key}">
      <img loading="lazy" src="${book.cover_url || "https://placehold.co/110x148/1d2432/ffffff?text=Book"}" alt="${book.title}" />
      <div>
        <div class="title">${book.title}</div>
        <div class="author">${book.author || "Unknown"}</div>
      </div>
    </article>
  `;
}

function sourceToReaderUrl(bookKey, source) {
  const params = new URLSearchParams({
    book: bookKey,
    format: source.format || "txt",
    src: source.url,
  });
  return `reader.html?${params.toString()}`;
}

function renderSynopsis(detailPayload) {
  const fallbackAuthor = (selected && selected.author) || "Unknown Author";
  const book = detailPayload.book || selected || {};
  const author = book.author || fallbackAuthor;
  const sources = detailPayload.sources || [];
  const links = book.external_links || [];
  const description = book.description || "No detailed synopsis found yet. Install metadata plugins to enrich this page.";
  const subjects = (book.subjects || []).slice(0, 10);

  const sourceHtml = sources.length
    ? sources
        .map(
          (src) => `
      <div class="source-item">
        <div>
          <div><strong>${escapeHtml(src.name || "Plugin Source")}</strong></div>
          <div style="font-size:12px;color:#94a3ba">${escapeHtml((src.format || "txt").toUpperCase())} • ${escapeHtml(src.plugin_id || "plugin")}</div>
        </div>
        <a href="${sourceToReaderUrl(book.book_key, src)}" target="_blank" rel="noopener noreferrer">Read via Plugin</a>
      </div>
    `
        )
        .join("")
    : `<div class="source-item"><div><strong>Reader unavailable</strong><div style="font-size:12px;color:#94a3ba">Install a source plugin to unlock in-app reading. This matches the Stremio-like source model.</div></div></div>`;

  const linksHtml = links.length
    ? links
        .map(
          (item) => `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label || "External")}</a>`
        )
        .join("")
    : '<a href="#">No external links available</a>';

  synopsis.innerHTML = `
    <div class="status-banner">Stremio-like flow: install source plugins to unlock in-app reading. Without sources, use external read or buy links.</div>
    <h3 style="margin:0 0 6px">${escapeHtml(book.title || "Untitled")}</h3>
    <div style="color:#94a3ba;font-size:13px">${escapeHtml(author)}</div>
    <p style="margin-top:10px">${escapeHtml(description)}</p>
    <div class="meta-grid">
      <div class="meta-item"><strong>Published</strong><br/>${escapeHtml(book.publication_date || "Unknown")}</div>
      <div class="meta-item"><strong>Rating</strong><br/>${escapeHtml(book.rating || 0)}</div>
    </div>
    <div class="pill-row">${subjects.map((s) => `<span class="pill">${escapeHtml(s)}</span>`).join("")}</div>
    <div class="action-row">
      <button class="action-btn" data-lib-action="bookmarked" data-book="${escapeHtml(book.book_key || "")}">Bookmark</button>
      <button class="action-btn" data-lib-action="reading" data-book="${escapeHtml(book.book_key || "")}">Mark Reading</button>
      <button class="action-btn" data-lib-action="completed" data-book="${escapeHtml(book.book_key || "")}">Mark Completed</button>
    </div>
    <div class="source-list">${sourceHtml}</div>
    <div class="external-links">${linksHtml}</div>
  `;
}

function renderContinueSection() {
  continueTitle.textContent = "Discover Picks";
  continueGrid.innerHTML = homeBooks.slice(0, 10).map(renderBookTile).join("");
  attachBookHandlers(continueGrid);
}

function showSection(title, showClear = true) {
  searchSectionTitle.textContent = title;
  clearSearch.hidden = !showClear;
  searchSection.hidden = false;
}

function hideSection() {
  searchSection.hidden = true;
}

async function upsertLibraryStatus(bookKey, status) {
  const token = localStorage.getItem(AUTH_TOKEN_KEY) || "";
  if (!token) {
    alert("Sign in first to use Library.");
    return;
  }

  const response = await fetch(`${API_BASE}/library/upsert`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ book_key: bookKey, status }),
  });
  if (!response.ok) {
    throw new Error(`Library update failed: ${response.status}`);
  }
}

async function renderDiscoverView() {
  showSection("Discover", false);
  const items = [
    ...(homeRails?.trending || []),
    ...(homeRails?.popular || []),
    ...(homeRails?.recommended || []),
    ...(homeRails?.new_releases || []),
  ];
  const dedup = [];
  const seen = new Set();
  items.forEach((book) => {
    if (!seen.has(book.book_key)) {
      seen.add(book.book_key);
      dedup.push(book);
      bookMap.set(book.book_key, book);
    }
  });
  searchGrid.innerHTML = dedup.slice(0, 40).map(renderBookTile).join("");
  attachBookHandlers(searchGrid);
}

async function renderLibraryView() {
  showSection("Library", false);
  const token = localStorage.getItem(AUTH_TOKEN_KEY) || "";
  if (!token) {
    searchGrid.innerHTML = "<div class='status-banner'>Library requires sign-in. Use the Guest/Signed In button in the header to authenticate.</div>";
    return;
  }

  const library = await apiGet("/library", token);
  const statusByBook = new Map();
  (library.items || []).forEach((entry) => {
    const statuses = statusByBook.get(entry.book_key) || [];
    statuses.push(entry.status);
    statusByBook.set(entry.book_key, statuses);
  });

  const keys = [...statusByBook.keys()].slice(0, 40);
  if (keys.length === 0) {
    searchGrid.innerHTML = "<div class='status-banner'>No library items yet. Open any book and click Bookmark/Mark Reading/Mark Completed.</div>";
    return;
  }

  const detailResponses = await Promise.all(
    keys.map(async (key) => {
      try {
        const payload = await apiGet(`/books/${encodeURIComponent(key)}`, token);
        const book = payload.book || { book_key: key, title: key, author: "" };
        book.__status = (statusByBook.get(key) || []).join(", ");
        return book;
      } catch (_error) {
        return { book_key: key, title: key, author: "", __status: (statusByBook.get(key) || []).join(", ") };
      }
    })
  );

  detailResponses.forEach((book) => bookMap.set(book.book_key, book));
  searchGrid.innerHTML = detailResponses.map(renderBookTile).join("");
  attachBookHandlers(searchGrid);
}

function setSelected(book) {
  selected = book;
  selectedBook.innerHTML = `
    <img src="${book.cover_url || "https://placehold.co/350x520/1d2432/ffffff?text=Book"}" alt="${book.title}" />
    <h3>${book.title}</h3>
    <div>${book.author || "Unknown Author"}</div>
    <div style="margin-top:8px;color:#94a3ba">Rating: ${book.rating || 0}</div>
  `;
  localStorage.setItem("nox_last_book", JSON.stringify(book));
}

async function setSelectedAndLoadDetail(book) {
  setSelected(book);
  const token = localStorage.getItem(AUTH_TOKEN_KEY) || "";
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const cacheKey = book.book_key;

  if (detailCache.has(cacheKey)) {
    renderSynopsis(detailCache.get(cacheKey));
  }

  try {
    const detailPayload = await fetch(`${API_BASE}/books/${encodeURIComponent(book.book_key)}`, { headers }).then((r) => {
      if (!r.ok) {
        throw new Error(`Detail load failed: ${r.status}`);
      }
      return r.json();
    });
    detailCache.set(cacheKey, detailPayload);
    persistDetailCache();
    renderSynopsis(detailPayload);
  } catch (error) {
    console.error(error);
    renderSynopsis({ book, sources: [], plugin_meta: [] });
  }
}

function attachBookHandlers(container = document) {
  container.querySelectorAll("[data-book]").forEach((node) => {
    node.addEventListener("click", () => {
      const key = node.getAttribute("data-book");
      const book = bookMap.get(key);
      if (book) setSelectedAndLoadDetail(book);
    });
  });
}

async function loadHome() {
  const rails = await apiGet("/books/home");
  homeRails = rails;
  homeBooks = [...rails.trending, ...rails.popular, ...rails.recommended, ...rails.new_releases];
  bookMap = new Map(homeBooks.map((book) => [book.book_key, book]));
  quickList.innerHTML = rails.popular.slice(0, 5).map(renderQuickItem).join("");
  renderContinueSection();

  const stored = localStorage.getItem("nox_last_book");
  if (stored) {
    const restored = JSON.parse(stored);
    setSelectedAndLoadDetail(restored);
  } else if (homeBooks.length) {
    setSelectedAndLoadDetail(homeBooks[0]);
  }
  attachBookHandlers(quickList);
}

async function doSearch(query) {
  const normalized = query.trim();
  if (normalized.length < 2) {
    hideSection();
    searchGrid.innerHTML = "";
    return;
  }

  if (searchController) {
    searchController.abort();
  }
  searchController = new AbortController();
  const response = await fetch(`${API_BASE}/search?q=${encodeURIComponent(normalized)}`, {
    signal: searchController.signal,
  });
  if (!response.ok) {
    throw new Error(`Search failed: ${response.status}`);
  }
  const data = await response.json();
  searchBooks = data.results;
  searchBooks.forEach((book) => bookMap.set(book.book_key, book));
  showSection("Search Results", true);
  searchGrid.innerHTML = searchBooks.slice(0, 20).map(renderBookTile).join("");
  if (searchBooks.length) setSelectedAndLoadDetail(searchBooks[0]);
  attachBookHandlers(searchGrid);
}

clearSearch.addEventListener("click", async () => {
  searchInput.value = "";
  hideSection();
  searchGrid.innerHTML = "";
});

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");

    const nav = button.getAttribute("data-nav");
    if (nav === "dashboard" || nav === "discover") {
      if (nav === "dashboard") {
        hideSection();
        searchInput.focus();
      } else {
        renderDiscoverView().catch((error) => {
          console.error(error);
        });
      }
      return;
    }
    if (nav === "library") {
      renderLibraryView().catch((error) => {
        console.error(error);
        searchGrid.innerHTML = "<div class='status-banner'>Unable to load Library right now.</div>";
      });
      return;
    }
    if (nav === "analytics") {
      searchSection.hidden = false;
      searchGrid.innerHTML = "<div class='status-banner'>Analytics coming next. Current tracked metric: saved reading progress per book.</div>";
      return;
    }
    if (nav === "settings") {
      searchSection.hidden = false;
      const hasToken = Boolean(localStorage.getItem(AUTH_TOKEN_KEY));
      searchGrid.innerHTML = `<div class='status-banner'>API: ${escapeHtml(API_BASE)}<br/>Auth: ${hasToken ? "Signed in" : "Guest"}</div>`;
    }
  });
});

synopsis.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  const status = target.getAttribute("data-lib-action");
  const bookKey = target.getAttribute("data-book");
  if (!status || !bookKey) {
    return;
  }
  upsertLibraryStatus(bookKey, status)
    .then(() => {
      target.textContent = "Saved";
    })
    .catch((error) => {
      console.error(error);
      alert("Failed to save library status.");
    });
});

accountBtn.addEventListener("click", async () => {
  const existing = localStorage.getItem(AUTH_TOKEN_KEY);
  if (existing) {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    accountBtn.textContent = "Guest";
    alert("Signed out.");
    return;
  }

  const email = window.prompt("Email for quick guest login:", `guest.${Date.now()}@nox.dev`);
  if (!email) return;
  const password = window.prompt("Password (min 8 chars):", "Password123");
  if (!password) return;

  const payload = JSON.stringify({ email, password });
  try {
    let token;
    try {
      const reg = await fetch(`${API_BASE}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (!reg.ok) {
        throw new Error("register_failed");
      }
      token = (await reg.json()).access_token;
    } catch (_) {
      const login = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (!login.ok) {
        throw new Error("Unable to authenticate");
      }
      token = (await login.json()).access_token;
    }

    localStorage.setItem(AUTH_TOKEN_KEY, token);
    accountBtn.textContent = "Signed In";
    if (selected) {
      await setSelectedAndLoadDetail(selected);
    }
  } catch (error) {
    console.error(error);
    alert("Auth failed. Check backend and try again.");
  }
});

searchInput.addEventListener("input", (event) => {
  const value = event.target.value;
  clearTimeout(window.__noxSearchTimer);
  window.__noxSearchTimer = setTimeout(() => {
    doSearch(value).catch((error) => {
      if (error && error.name === "AbortError") {
        return;
      }
      console.error(error);
    });
  }, 420);
});

loadHome().catch((error) => {
  console.error(error);
  synopsis.textContent = "Unable to load API data. Start backend and ensure /books/home is reachable.";
});

accountBtn.textContent = localStorage.getItem(AUTH_TOKEN_KEY) ? "Signed In" : "Guest";
localStorage.removeItem("nox_continue_books");
