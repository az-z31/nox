const API_BASE = localStorage.getItem("nox_api_base") || "http://localhost:8000/api/v1";
const TOKEN = localStorage.getItem("nox_token") || "";

const txtReader = document.getElementById("txtReader");
const epubReader = document.getElementById("epubReader");
const pdfCanvas = document.getElementById("pdfCanvas");
const chapterList = document.getElementById("chapterList");
const formatType = document.getElementById("formatType");
const sourceUrl = document.getElementById("sourceUrl");
const fontSize = document.getElementById("fontSize");
const readerProgress = document.getElementById("readerProgress");
const readerProgressLabel = document.getElementById("readerProgressLabel");

let epubBook;

function setVisible(format) {
  txtReader.style.display = format === "txt" ? "block" : "none";
  epubReader.style.display = format === "epub" ? "block" : "none";
  pdfCanvas.style.display = format === "pdf" ? "block" : "none";
}

async function loadText(url) {
  const response = await fetch(url);
  txtReader.textContent = await response.text();
}

async function loadEpub(url) {
  epubReader.innerHTML = "";
  epubBook = ePub(url);
  const rendition = epubBook.renderTo("epubReader", {
    width: "100%",
    height: "620px",
  });
  await rendition.display();

  const nav = await epubBook.loaded.navigation;
  chapterList.innerHTML = nav.toc
    .map((item, index) => `<div data-href="${item.href}" style="padding:6px;cursor:pointer">${index + 1}. ${item.label}</div>`)
    .join("");

  chapterList.querySelectorAll("[data-href]").forEach((node) => {
    node.addEventListener("click", () => rendition.display(node.getAttribute("data-href")));
  });
}

async function loadPdf(url) {
  const pdfjs = globalThis.pdfjsLib;
  pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs";
  const loadingTask = pdfjs.getDocument(url);
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 1.3 });
  const context = pdfCanvas.getContext("2d");
  pdfCanvas.width = viewport.width;
  pdfCanvas.height = viewport.height;
  await page.render({ canvasContext: context, viewport }).promise;
}

document.getElementById("loadBook").addEventListener("click", async () => {
  const format = formatType.value;
  const url = sourceUrl.value.trim();
  if (!url) return;

  setVisible(format);
  if (format === "txt") await loadText(url);
  if (format === "epub") await loadEpub(url);
  if (format === "pdf") await loadPdf(url);
});

async function loadFromState(format, url) {
  if (!url) return;
  formatType.value = format;
  sourceUrl.value = url;
  setVisible(format);
  if (format === "txt") await loadText(url);
  if (format === "epub") await loadEpub(url);
  if (format === "pdf") await loadPdf(url);
}

fontSize.addEventListener("input", () => {
  txtReader.style.fontSize = `${fontSize.value}px`;
});

readerProgress.addEventListener("input", () => {
  readerProgressLabel.textContent = `${readerProgress.value}%`;
});

document.getElementById("toggleTheme").addEventListener("click", () => {
  document.body.classList.toggle("light");
});

document.getElementById("saveProgress").addEventListener("click", async () => {
  const lastBook = JSON.parse(localStorage.getItem("nox_last_book") || "null");
  if (!TOKEN || !lastBook) return;

  await fetch(`${API_BASE}/reader/progress`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({
      book_key: lastBook.book_key,
      progress_percent: Number(readerProgress.value),
      chapter_ref: "chapter-1",
      locator: `p=${readerProgress.value}`,
    }),
  });
});

setVisible("txt");
txtReader.textContent = "Load a TXT, EPUB, or PDF source URL to begin reading. Highlights and bookmarks are persisted through backend APIs.";

const params = new URLSearchParams(window.location.search);
const formatFromQuery = (params.get("format") || "").toLowerCase();
const srcFromQuery = params.get("src") || "";
if (srcFromQuery && ["txt", "epub", "pdf"].includes(formatFromQuery)) {
  loadFromState(formatFromQuery, srcFromQuery).catch((error) => {
    console.error(error);
  });
}
