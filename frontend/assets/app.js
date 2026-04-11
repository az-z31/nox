const API_BASE = localStorage.getItem("nox_api_base") || "http://localhost:8000/api/v1";
const AUTH_TOKEN_KEY = "nox_token";
const DETAIL_CACHE_KEY = "nox_detail_cache";

const continueGrid = document.getElementById("continueGrid");
const continueTitle = document.querySelector(".continue-reading h2");
const continuePrev = document.getElementById("continuePrev");
const continueNext = document.getElementById("continueNext");
const continueSection = document.getElementById("continueSection");
const searchSection = document.getElementById("searchSection");
const searchSectionTitle = document.getElementById("searchSectionTitle");
const searchGrid = document.getElementById("searchGrid");
const clearSearch = document.getElementById("clearSearch");
const selectedBook = document.getElementById("selectedBook");
const quickList = document.getElementById("quickList");
const synopsis = document.getElementById("synopsis");
const searchInput = document.getElementById("searchInput");
const accountBtn = document.getElementById("accountBtn");
const overviewPanel = document.getElementById("overviewPanel");
const closeOverviewBtn = document.getElementById("closeOverviewBtn");
const overviewBackdrop = document.getElementById("overviewBackdrop");
const appShell = document.querySelector(".app-shell");

let mode = "dashboard";
let homeRails = null;
let homeBooks = [];
let searchBooks = [];
let bookMap = new Map();
let selected = null;
let searchController = null;
let detailCache = new Map(Object.entries(JSON.parse(localStorage.getItem(DETAIL_CACHE_KEY) || "{}")));
let detailRequestSeq = 0;
let viewRenderToken = 0;

function beginViewRender() {
  viewRenderToken += 1;
  return viewRenderToken;
}

function isStaleView(token) {
  return token !== viewRenderToken;
}

function getToken() {
  return localStorage.getItem(AUTH_TOKEN_KEY) || "";
}

function persistDetailCache() {
  localStorage.setItem(DETAIL_CACHE_KEY, JSON.stringify(Object.fromEntries(detailCache.entries())));
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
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
  const status = book.__status ? `<span class="status">${escapeHtml(book.__status)}</span>` : "";
  return `
    <article class="book-chip" data-book="${escapeHtml(book.book_key)}">
      <img loading="lazy" src="${book.cover_url || "https://placehold.co/300x450/1d2432/ffffff?text=Book"}" alt="${escapeHtml(book.title)}" />
      <div class="title">${escapeHtml(book.title)}</div>
      <div class="author">${escapeHtml(book.author || "Unknown Author")}</div>
      ${status}
    </article>
  `;
}

function renderQuickItem(book) {
  return `
    <article class="quick-item" data-book="${escapeHtml(book.book_key)}">
      <img loading="lazy" src="${book.cover_url || "https://placehold.co/110x148/1d2432/ffffff?text=Book"}" alt="${escapeHtml(book.title)}" />
      <div>
        <div class="title">${escapeHtml(book.title)}</div>
        <div class="author">${escapeHtml(book.author || "Unknown")}</div>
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

function renderOverview(detailPayload) {
  const fallbackAuthor = (selected && selected.author) || "Unknown Author";
  const book = detailPayload.book || selected || {};
  const author = book.author || fallbackAuthor;
  const sources = detailPayload.sources || [];
  const links = book.external_links || [];
  const description = book.description || "No detailed overview found for this title yet.";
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
    : `<div class="source-item"><div><strong>Reader unavailable</strong><div style="font-size:12px;color:#94a3ba">Install a source plugin to unlock in-app reading.</div></div></div>`;

  const linksHtml = links.length
    ? links
        .map((item) => `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label || "External")}</a>`)
        .join("")
    : '<a href="#">No external links available</a>';

  synopsis.innerHTML = `
    <div class="overview-head">
      <img class="overview-cover" src="${book.cover_url || "https://placehold.co/260x380/1d2432/ffffff?text=Book"}" alt="${escapeHtml(book.title || "Book cover")}" />
      <div>
        <div class="status-banner">Book overview panel. Close anytime with X.</div>
        <h3 style="margin:0 0 6px">${escapeHtml(book.title || "Untitled")}</h3>
        <div style="color:#94a3ba;font-size:13px">${escapeHtml(author)}</div>
      </div>
    </div>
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
  overviewPanel.classList.remove("closed");
  overviewBackdrop.classList.remove("hidden");
  appShell.classList.add("modal-active");
}

function renderOverviewLoading(book) {
  synopsis.innerHTML = `
    <div class="overview-head">
      <img class="overview-cover" src="${book.cover_url || "https://placehold.co/260x380/1d2432/ffffff?text=Book"}" alt="${escapeHtml(book.title || "Book cover")}" />
      <div>
        <div class="status-banner">Loading metadata...</div>
        <h3 style="margin:0 0 6px">${escapeHtml(book.title || "Untitled")}</h3>
        <div style="color:#94a3ba;font-size:13px">${escapeHtml(book.author || "Unknown Author")}</div>
      </div>
    </div>
    <div class="loading-line wide"></div>
    <div style="height:8px"></div>
    <div class="loading-line wide"></div>
    <div style="height:8px"></div>
    <div class="loading-line mid"></div>
    <div style="height:14px"></div>
    <div class="loading-line short"></div>
  `;
  overviewPanel.classList.remove("closed");
  overviewBackdrop.classList.remove("hidden");
  appShell.classList.add("modal-active");
}

function closeOverview() {
  overviewPanel.classList.add("closed");
  overviewBackdrop.classList.add("hidden");
  appShell.classList.remove("modal-active");
}

function selectBookCard(book) {
  selected = book;
  localStorage.setItem("nox_last_book", JSON.stringify(book));
}

async function loadBookDetail(book) {
  selectBookCard(book);
  const requestId = ++detailRequestSeq;
  const cacheKey = book.book_key;
  renderOverviewLoading(book);

  if (detailCache.has(cacheKey)) {
    if (requestId !== detailRequestSeq) return;
    renderOverview({ ...detailCache.get(cacheKey), book: { ...book, ...(detailCache.get(cacheKey).book || {}) } });
  }

  try {
    const response = await fetch(`${API_BASE}/books/${encodeURIComponent(book.book_key)}`, { headers: authHeaders() });
    if (!response.ok) throw new Error(`Detail load failed: ${response.status}`);
    const payload = await response.json();
    if (requestId !== detailRequestSeq) return;
    detailCache.set(cacheKey, payload);
    persistDetailCache();
    renderOverview({ ...payload, book: { ...book, ...(payload.book || {}) } });
  } catch (_error) {
    if (requestId !== detailRequestSeq) return;
    renderOverview({ book, sources: [], plugin_meta: [] });
  }
}

function attachBookHandlers(container) {
  container.querySelectorAll("[data-book]").forEach((node) => {
    node.addEventListener("click", () => {
      const key = node.getAttribute("data-book");
      const book = bookMap.get(key);
      if (book) loadBookDetail(book);
    });
  });
}

function showSection(title, showClear = false) {
  searchSectionTitle.textContent = title;
  clearSearch.hidden = !showClear;
  searchSection.hidden = false;
}

function setSectionHeadless(isHeadless) {
  searchSection.classList.toggle("headless", isHeadless);
}

function hideSection() {
  searchSection.hidden = true;
  searchGrid.innerHTML = "";
}

function setSearchEnabled(enabled) {
  searchInput.hidden = !enabled;
  if (!enabled) {
    searchInput.value = "";
    clearSearch.hidden = true;
    if (searchController) {
      searchController.abort();
      searchController = null;
    }
  }
}

async function renderDashboardContinue(viewToken) {
  if (isStaleView(viewToken)) return;
  continueSection.hidden = false;
  continueTitle.textContent = "Continue Reading";
  const authToken = getToken();
  if (!authToken) {
    continueGrid.innerHTML = "<div class='status-banner'>Sign in to track and resume books in Continue Reading.</div>";
    continuePrev.classList.add("hidden");
    continueNext.classList.add("hidden");
    return;
  }

  let entries = [];
  try {
    entries = (await apiGet("/library/continue", authToken)).items || [];
  } catch (_error) {
    if (isStaleView(viewToken)) return;
    continueGrid.innerHTML = "<div class='status-banner'>Unable to load Continue Reading right now.</div>";
    return;
  }

  if (isStaleView(viewToken)) return;

  if (entries.length === 0) {
    continueGrid.innerHTML = "<div class='status-banner'>No active reading progress yet.</div>";
    continuePrev.classList.add("hidden");
    continueNext.classList.add("hidden");
    return;
  }

  const books = await Promise.all(
    entries.slice(0, 10).map(async (entry) => {
      try {
        const payload = await apiGet(`/books/${encodeURIComponent(entry.book_key)}`, authToken);
        const book = payload.book || { book_key: entry.book_key, title: entry.book_key, author: "" };
        book.__status = `${Math.round(entry.progress_percent)}%`;
        return book;
      } catch (_error) {
        return { book_key: entry.book_key, title: entry.book_key, author: "", __status: `${Math.round(entry.progress_percent)}%` };
      }
    })
  );

  if (isStaleView(viewToken)) return;

  books.forEach((book) => bookMap.set(book.book_key, book));
  continueGrid.innerHTML = books.map(renderBookTile).join("");
  attachBookHandlers(continueGrid);
  bindRailControls(continueGrid, continuePrev, continueNext);
}

function renderDashboardPicks(viewToken) {
  if (isStaleView(viewToken)) return;
  const picks = homeRails ? [...homeRails.recommended, ...homeRails.popular].slice(0, 20) : [];
  picks.forEach((book) => bookMap.set(book.book_key, book));
  showSection("Discover Picks", false);
  searchGrid.innerHTML = picks.length
    ? picks.map(renderBookTile).join("")
    : "<div class='status-banner'>No picks available yet.</div>";
  attachBookHandlers(searchGrid);
}

async function renderDashboardView(viewToken) {
  if (isStaleView(viewToken)) return;
  mode = "dashboard";
  setSearchEnabled(false);
  setSectionHeadless(false);
  closeOverview();
  await renderDashboardContinue(viewToken);
  if (isStaleView(viewToken)) return;
  renderDashboardPicks(viewToken);
}

async function renderDiscoverView(viewToken) {
  if (isStaleView(viewToken)) return;
  mode = "discover";
  setSearchEnabled(true);
  setSectionHeadless(true);
  continueSection.hidden = true;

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

  if (isStaleView(viewToken)) return;

  showSection("", false);
  const groups = new Map();
  dedup.slice(0, 60).forEach((book) => {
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

  searchGrid.querySelectorAll("[data-genre-prev]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.getAttribute("data-genre-prev");
      const row = searchGrid.querySelector(`[data-genre-row="${key}"]`);
      const prev = button;
      const next = searchGrid.querySelector(`[data-genre-next="${key}"]`);
      if (row) {
        row.scrollBy({ left: -420, behavior: "smooth" });
        bindRailControls(row, prev, next);
      }
    });
  });

  searchGrid.querySelectorAll("[data-genre-next]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.getAttribute("data-genre-next");
      const row = searchGrid.querySelector(`[data-genre-row="${key}"]`);
      const next = button;
      const prev = searchGrid.querySelector(`[data-genre-prev="${key}"]`);
      if (row) {
        row.scrollBy({ left: 420, behavior: "smooth" });
        bindRailControls(row, prev, next);
      }
    });
  });

  searchGrid.querySelectorAll("[data-genre-row]").forEach((row) => {
    const key = row.getAttribute("data-genre-row");
    const prev = searchGrid.querySelector(`[data-genre-prev="${key}"]`);
    const next = searchGrid.querySelector(`[data-genre-next="${key}"]`);
    bindRailControls(row, prev, next);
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

async function renderLibraryView(viewToken) {
  if (isStaleView(viewToken)) return;
  mode = "library";
  setSearchEnabled(false);
  setSectionHeadless(false);
  continueSection.hidden = true;
  closeOverview();

  const authToken = getToken();
  showSection("Library", false);
  if (!authToken) {
    searchGrid.innerHTML = "<div class='status-banner'>Library requires sign-in. Click Guest/Signed In in the header.</div>";
    return;
  }

  const [library, uploads] = await Promise.all([apiGet("/library", authToken), apiGet("/library/uploads", authToken)]);
  if (isStaleView(viewToken)) return;

  const statusByBook = new Map();
  (library.items || []).forEach((item) => {
    const statuses = statusByBook.get(item.book_key) || [];
    statuses.push(item.status);
    statusByBook.set(item.book_key, statuses);
  });

  const keys = [...statusByBook.keys()].slice(0, 30);
  const savedBooks = await Promise.all(
    keys.map(async (key) => {
      try {
        const payload = await apiGet(`/books/${encodeURIComponent(key)}`, authToken);
        const book = payload.book || { book_key: key, title: key, author: "" };
        book.__status = (statusByBook.get(key) || []).join(", ");
        return book;
      } catch (_error) {
        return { book_key: key, title: key, author: "", __status: (statusByBook.get(key) || []).join(", ") };
      }
    })
  );

  if (isStaleView(viewToken)) return;

  savedBooks.forEach((book) => bookMap.set(book.book_key, book));
  const savedHtml = savedBooks.length
    ? `<div class="status-banner">Saved Books</div>${savedBooks.map(renderBookTile).join("")}`
    : "<div class='status-banner'>No saved books yet. Use Bookmark/Mark actions in a book overview.</div>";

  searchGrid.innerHTML = `${savedHtml}<div style="grid-column:1/-1"><div class='status-banner'>Uploaded Documents</div>${uploadPanelTemplate()}</div>`;
  attachBookHandlers(searchGrid);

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
        <div style="font-size:12px;color:#94a3ba">${escapeHtml(item.author || "Unknown author")} • ${escapeHtml(item.file_type.toUpperCase())}${item.inferred_from_metadata ? " • metadata scanned" : " • filename fallback"}</div>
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
    if (!file) {
      alert("Choose a PDF or EPUB file first.");
      return;
    }
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`${API_BASE}/library/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken}` },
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
    const title = titleInput ? titleInput.value : "";
    const author = authorInput ? authorInput.value : "";

    const response = await fetch(`${API_BASE}/library/uploads/${uploadId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ title, author }),
    });
    if (!response.ok) {
      alert("Rename failed");
      return;
    }

    const item = (uploads.items || []).find((x) => x.id === uploadId);
    if (item) {
      item.title = title;
      item.author = author;
    }
    renderUploads();
  });
}

async function doSearch(query) {
  if (mode !== "discover") {
    return;
  }
  const normalized = query.trim();
  if (normalized.length < 2) {
    if (mode === "dashboard") {
      renderDashboardPicks();
    } else if (mode === "discover") {
      await renderDiscoverView();
    }
    return;
  }

  if (searchController) searchController.abort();
  searchController = new AbortController();
  const response = await fetch(`${API_BASE}/search?q=${encodeURIComponent(normalized)}`, { signal: searchController.signal });
  if (!response.ok) throw new Error(`Search failed: ${response.status}`);

  const data = await response.json();
  if (mode !== "discover") return;
  searchBooks = data.results || [];
  searchBooks.forEach((book) => bookMap.set(book.book_key, book));
  showSection("Search Results", true);
  searchGrid.innerHTML = searchBooks.length
    ? searchBooks.slice(0, 24).map(renderBookTile).join("")
    : "<div class='status-banner'>No matching books found.</div>";
  attachBookHandlers(searchGrid);
}

function setActiveNav(nav) {
  document.querySelectorAll(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.getAttribute("data-nav") === nav);
  });
}

function bindRailControls(row, prevBtn, nextBtn) {
  if (!row || !prevBtn || !nextBtn) {
    return;
  }

  const update = () => {
    const max = Math.max(0, row.scrollWidth - row.clientWidth - 2);
    const left = row.scrollLeft;
    prevBtn.classList.toggle("hidden", left <= 2);
    nextBtn.classList.toggle("hidden", left >= max);
  };

  row.removeEventListener("scroll", row.__noxScrollHandler || (() => {}));
  row.__noxScrollHandler = update;
  row.addEventListener("scroll", update, { passive: true });
  update();
}

async function loadHome() {
  homeRails = await apiGet("/books/home");
  homeBooks = [...homeRails.trending, ...homeRails.popular, ...homeRails.recommended, ...homeRails.new_releases];
  homeBooks.forEach((book) => bookMap.set(book.book_key, book));

  if (quickList) {
    quickList.innerHTML = (homeRails.popular || []).slice(0, 6).map(renderQuickItem).join("");
    attachBookHandlers(quickList);
  }

  if (selectedBook) {
    selectedBook.innerHTML = "<div class='status-banner'>Select a book to open its overview.</div>";
  }
  synopsis.innerHTML = "<div class='status-banner'>Book overview is hidden by default. Click any book card to open it.</div>";
  overviewPanel.classList.add("closed");

  await renderDashboardView(beginViewRender());
}

clearSearch.addEventListener("click", () => {
  if (mode !== "discover") {
    return;
  }
  searchInput.value = "";
  if (mode === "dashboard") {
    renderDashboardPicks(beginViewRender());
  } else if (mode === "discover") {
    const token = beginViewRender();
    renderDiscoverView(token).catch(() => {});
  }
});

continuePrev.addEventListener("click", () => {
  continueGrid.scrollBy({ left: -420, behavior: "smooth" });
  bindRailControls(continueGrid, continuePrev, continueNext);
});

continueNext.addEventListener("click", () => {
  continueGrid.scrollBy({ left: 420, behavior: "smooth" });
  bindRailControls(continueGrid, continuePrev, continueNext);
});

closeOverviewBtn.addEventListener("click", () => {
  closeOverview();
});

overviewBackdrop.addEventListener("click", () => {
  closeOverview();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeOverview();
  }
});

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    const nav = button.getAttribute("data-nav");
    const token = beginViewRender();
    setActiveNav(nav);

    if (nav === "dashboard") {
      renderDashboardView(token).catch(() => {});
      return;
    }
    if (nav === "discover") {
      renderDiscoverView(token).catch(() => {});
      return;
    }
    if (nav === "library") {
      renderLibraryView(token).catch(() => {
        showSection("Library", false);
        searchGrid.innerHTML = "<div class='status-banner'>Unable to load Library right now.</div>";
      });
      return;
    }
    if (nav === "analytics") {
      setSearchEnabled(false);
      setSectionHeadless(false);
      continueSection.hidden = true;
      overviewPanel.classList.add("closed");
      showSection("Analytics", false);
      searchGrid.innerHTML = "<div class='status-banner'>Analytics view coming next.</div>";
      return;
    }
    if (nav === "settings") {
      setSearchEnabled(false);
      setSectionHeadless(false);
      continueSection.hidden = true;
      overviewPanel.classList.add("closed");
      showSection("Settings", false);
      searchGrid.innerHTML = `<div class='status-banner'>API: ${escapeHtml(API_BASE)}<br/>Auth: ${getToken() ? "Signed in" : "Guest"}</div>`;
    }
  });
});

synopsis.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const status = target.getAttribute("data-lib-action");
  const bookKey = target.getAttribute("data-book");
  if (!status || !bookKey) return;

  const token = getToken();
  if (!token) {
    alert("Sign in first to save to Library.");
    return;
  }

  fetch(`${API_BASE}/library/upsert`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ book_key: bookKey, status }),
  })
    .then((r) => {
      if (!r.ok) throw new Error("save failed");
      target.textContent = "Saved";
    })
    .catch(() => {
      alert("Failed to save library status.");
    });
});

accountBtn.addEventListener("click", async () => {
  if (getToken()) {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    accountBtn.textContent = "Guest";
    await renderDashboardView(beginViewRender());
    return;
  }

  const email = window.prompt("Email:", `guest.${Date.now()}@nox.dev`);
  if (!email) return;
  const password = window.prompt("Password:", "Password123");
  if (!password) return;

  const payload = JSON.stringify({ email, password });
  try {
    let token = "";
    const reg = await fetch(`${API_BASE}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    if (reg.ok) {
      token = (await reg.json()).access_token;
    } else {
      const login = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      if (!login.ok) throw new Error("auth failed");
      token = (await login.json()).access_token;
    }

    localStorage.setItem(AUTH_TOKEN_KEY, token);
    accountBtn.textContent = "Signed In";
    await renderDashboardView(beginViewRender());
  } catch (_error) {
    alert("Auth failed.");
  }
});

searchInput.addEventListener("input", (event) => {
  clearTimeout(window.__noxSearchTimer);
  const value = event.target.value;
  window.__noxSearchTimer = setTimeout(() => {
    doSearch(value).catch((error) => {
      if (error && error.name === "AbortError") return;
      console.error(error);
    });
  }, 350);
});

accountBtn.textContent = getToken() ? "Signed In" : "Guest";
setSearchEnabled(false);
loadHome().catch((error) => {
  console.error(error);
  synopsis.textContent = "Unable to load API data. Start backend and refresh.";
});
