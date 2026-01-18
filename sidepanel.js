// ================================
// SMART PAGE ANALYZER – WORKING VERSION
// NO API, NO AI, NO ERRORS
// ================================

let allPages = [];
let currentPageData = null;

// Load saved pages
loadAllPages();

// UI events
document.getElementById("analyze-btn").addEventListener("click", analyzeCurrentPage);
document.getElementById("summary-current").addEventListener("click", () => showSummary("current"));
document.getElementById("summary-all").addEventListener("click", () => showSummary("all"));
document.getElementById("download-btn").addEventListener("click", downloadData);
document.getElementById("clear-btn").addEventListener("click", clearAllData);

// ================================
// MAIN ANALYZE FUNCTION
// ================================
async function analyzeCurrentPage() {
  const btn = document.getElementById("analyze-btn");
  btn.disabled = true;
  btn.textContent = "🔍 Analyzing...";

  hideEmptyState();
  showLoading("Reading page content...");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      function: extractPageContent
    });

    const pageData = results[0].result;

    if (!pageData || pageData.content.length < 100) {
      throw new Error("Not enough readable content on this page.");
    }

    showLoading("Analyzing content...");

    const keywords = extractKeywords(pageData.content);
    const notes = extractNotes(pageData.content);
    const summary = generateSummaryText(pageData.content);

    const pageRecord = {
      id: Date.now(),
      title: pageData.title,
      url: pageData.url,
      keywords,
      notes,
      summary,
      timestamp: Date.now()
    };

    allPages.push(pageRecord);
    currentPageData = pageRecord;

    await chrome.storage.local.set({ all_pages: allPages });

    displayCurrentPage(pageRecord);
    updateStats();

    // Highlight keywords on page
    chrome.tabs.sendMessage(tab.id, {
      type: "HIGHLIGHT_KEYWORDS",
      keywords
    });

    hideLoading();
    showMessage("✅ Page analyzed successfully!", "success");

  } catch (err) {
    hideLoading();
    showMessage("❌ " + err.message, "error");
  }

  btn.disabled = false;
  btn.textContent = "🔍 Analyze This Page";
}

// ================================
// PAGE CONTENT (RUNS IN TAB)
// ================================
function extractPageContent() {
  return {
    title: document.title,
    url: location.href,
    content: document.body.innerText.replace(/\s+/g, " ").slice(0, 6000)
  };
}

// ================================
// SIMPLE NLP (LOCAL, FREE)
// ================================
function extractKeywords(text) {
  const stopwords = new Set([
    "the","and","for","with","that","this","from","are","was","were","have",
    "has","will","your","you","but","not","can","all","use","using"
  ]);

  const freq = {};
  text.toLowerCase().match(/\b[a-z]{4,}\b/g)?.forEach(word => {
    if (!stopwords.has(word)) {
      freq[word] = (freq[word] || 0) + 1;
    }
  });

  return Object.entries(freq)
    .sort((a,b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);
}

function extractNotes(text) {
  return text
    .split(". ")
    .filter(s => s.length > 40)
    .slice(0, 6)
    .map(s => s.trim() + ".");
}

function generateSummaryText(text) {
  return text
    .split(". ")
    .slice(0, 4)
    .join(". ") + ".";
}

// ================================
// UI DISPLAY
// ================================
function displayCurrentPage(page) {
  document.getElementById("current-page-section").style.display = "block";
  document.getElementById("action-buttons").style.display = "grid";

  document.getElementById("current-page-info").innerHTML = `
    <div class="page-info">
      <div class="page-title">${escapeHtml(page.title)}</div>
      <div class="page-url">${escapeHtml(page.url)}</div>
    </div>
  `;

  document.getElementById("keywords-container").innerHTML =
    page.keywords.map(k => `<span class="keyword-tag">${escapeHtml(k)}</span>`).join("");

  document.getElementById("notes-container").innerHTML =
    page.notes.map(n => `<div class="note-item">${escapeHtml(n)}</div>`).join("");
}

function showSummary(type) {
  if (type === "current" && !currentPageData) return;
  if (type === "all" && allPages.length === 0) return;

  const text = type === "current"
    ? currentPageData.summary
    : allPages.map(p => p.summary).join("\n\n");

  document.getElementById("summary-section").style.display = "block";
  document.getElementById("summary-container").innerHTML = `
    <div class="summary-box">
      <p>${escapeHtml(text)}</p>
    </div>
  `;
}

// ================================
// STORAGE & UTILS
// ================================
function loadAllPages() {
  chrome.storage.local.get(["all_pages"], res => {
    if (res.all_pages) {
      allPages = res.all_pages;
      currentPageData = allPages[allPages.length - 1];
      displayCurrentPage(currentPageData);
      hideEmptyState();
      updateStats();
    }
  });
}

function updateStats() {
  document.getElementById("pages-count").textContent = allPages.length;
  document.getElementById("notes-count").textContent =
    allPages.reduce((s,p) => s + p.notes.length, 0);
}

function downloadData() {
  const blob = new Blob([JSON.stringify(allPages, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "page-analysis.json";
  a.click();
}

function clearAllData() {
  chrome.storage.local.clear();
  location.reload();
}

// ================================
function showLoading(msg) {
  document.getElementById("message-area").innerHTML = `<p>${msg}</p>`;
}
function hideLoading() {
  document.getElementById("message-area").innerHTML = "";
}
function showMessage(msg, type) {
  document.getElementById("message-area").innerHTML = `<div class="${type}">${msg}</div>`;
}
function showEmptyState() {
  document.getElementById("empty-state").style.display = "block";
}
function hideEmptyState() {
  document.getElementById("empty-state").style.display = "none";
}
function escapeHtml(text) {
  const d = document.createElement("div");
  d.textContent = text;
  return d.innerHTML;
}
