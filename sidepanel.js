// ================================
// GLOBAL STATE VARIABLES
// ================================
let allPages = [];
let currentPageData = null;

// ================================
// INITIALIZE ON PAGE LOAD
// ================================
document.addEventListener('DOMContentLoaded', () => {
  console.log('Side panel loaded');
  
  // Load previously analyzed pages
  loadAllPages();
  
  // UI Event Listeners
  document.getElementById("analyze-btn").addEventListener("click", analyzeCurrentPage);
  document.getElementById("summary-current").addEventListener("click", () => showSummary("current"));
  document.getElementById("summary-all").addEventListener("click", () => showSummary("all"));
  document.getElementById("download-btn").addEventListener("click", downloadAsPDF);
  document.getElementById("clear-btn").addEventListener("click", clearAllData);
  
  // Check if jsPDF is loaded
  if (typeof window.jspdf === 'undefined') {
    console.warn('jsPDF library not loaded yet');
  } else {
    console.log('jsPDF library loaded successfully');
  }
});

// ================================
// MAIN ANALYZE FUNCTION
// ================================
async function analyzeCurrentPage() {
  const btn = document.getElementById("analyze-btn");
  btn.disabled = true;
  btn.textContent = "🔍 Analyzing...";

  hideEmptyState();
  showLoading("📖 Reading the webpage...");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab || !tab.id) {
      throw new Error("No active tab found");
    }
    
    console.log("Analyzing tab:", tab.url);

    // Check if we can access this page
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://') || tab.url.startsWith('edge://')) {
      throw new Error("Cannot analyze browser internal pages. Please navigate to a regular webpage.");
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      function: extractPageContent
    });

    const pageData = results[0].result;

    if (!pageData || pageData.content.length < 100) {
      throw new Error("This page doesn't have enough text content to analyze.");
    }

    showLoading("🧠 Identifying important concepts...");

    // Comprehensive analysis
    const keywords = extractKeywords(pageData.content);
    const importantConcepts = extractImportantConcepts(pageData.content, keywords);
    const keyPoints = extractKeyPoints(pageData.content);
    const simpleSummary = generateSimpleHumanSummary(pageData.title, pageData.content, keywords, importantConcepts);
    const detailedExplanation = generateDetailedExplanation(pageData.content, importantConcepts);
    const additionalContext = extractAdditionalContext(pageData.content);

    const pageRecord = {
      id: Date.now(),
      title: pageData.title,
      url: pageData.url,
      keywords,
      importantConcepts,
      keyPoints,
      simpleSummary,
      detailedExplanation,
      additionalContext,
      timestamp: new Date().toLocaleString(),
      wordCount: pageData.content.split(/\s+/).length,
      originalLength: pageData.content.length
    };

    allPages.push(pageRecord);
    currentPageData = pageRecord;
    await chrome.storage.local.set({ all_pages: allPages });

    displayCurrentPage(pageRecord);
    updateStats();

    // Highlight important terms on page
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: "HIGHLIGHT_KEYWORDS",
        keywords: keywords.slice(0, 5)
      });
    } catch (e) {
      console.log("Could not highlight keywords:", e);
    }

    hideLoading();
    showMessage("✅ Page simplified successfully! Scroll down to see the analysis.", "success");

  } catch (err) {
    hideLoading();
    showMessage("❌ Error: " + err.message, "error");
    console.error(err);
  }

  btn.disabled = false;
  btn.textContent = "🔍 Analyze This Page";
}

// ================================
// PAGE CONTENT EXTRACTION
// ================================
function extractPageContent() {
  // Try to get main content area
  const selectors = [
    'main',
    'article', 
    '[role="main"]',
    '.main-content',
    '.content',
    '#content',
    '.post-content',
    '.entry-content'
  ];
  
  let mainContent = null;
  for (const selector of selectors) {
    mainContent = document.querySelector(selector);
    if (mainContent) break;
  }
  
  const contentElement = mainContent || document.body;
  
  return {
    title: document.title,
    url: location.href,
    content: contentElement.innerText
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 20000)
  };
}

// ================================
// INTELLIGENT CONTENT ANALYSIS
// ================================

function extractKeywords(text) {
  const stopwords = new Set([
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "have", "has", "will", "your", "you", "but", "not", "can", "all", "use",
    "using", "about", "into", "than", "them", "these", "their", "been", "more",
    "when", "where", "which", "who", "also", "some", "other", "such", "what",
    "there", "would", "could", "should", "said", "make", "like", "time", "just",
    "know", "take", "people", "year", "good", "way", "because", "most", "get"
  ]);

  const freq = {};
  const words = text.toLowerCase().match(/\b[a-z]{4,}\b/g) || [];
  
  words.forEach(word => {
    if (!stopwords.has(word)) {
      freq[word] = (freq[word] || 0) + 1;
    }
  });

  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([word]) => word);
}

function extractImportantConcepts(text, keywords) {
  const sentences = text
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => s.length > 30);

  const concepts = [];
  const keywordSet = new Set(keywords);

  sentences.forEach(sentence => {
    const lowerSentence = sentence.toLowerCase();
    const matchedKeywords = keywords.filter(kw => lowerSentence.includes(kw));
    
    if (matchedKeywords.length >= 2) {
      concepts.push({
        text: sentence,
        relevance: matchedKeywords.length
      });
    }
  });

  return concepts
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 6)
    .map(c => c.text);
}

function extractKeyPoints(text) {
  const sentences = text
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => s.length > 35 && s.length < 200);

  const scored = sentences.map((sentence, idx) => {
    let score = 0;
    
    // Position scoring
    if (idx < 3) score += 5;
    else if (idx < 10) score += 3;
    
    // Content indicators
    const indicators = [
      /\bimportant\b/i, /\bkey\b/i, /\bmain\b/i, /\bessential\b/i,
      /\bsignificant\b/i, /\bcrucial\b/i, /\bprimary\b/i, /\bfundamental\b/i,
      /\bnote that\b/i, /\bremember\b/i, /\bconsider\b/i
    ];
    
    indicators.forEach(pattern => {
      if (pattern.test(sentence)) score += 3;
    });
    
    // Numbers and data
    if (/\d+%|\d+\s*(percent|million|billion|thousand)/.test(sentence)) score += 2;
    
    // Questions (often important)
    if (sentence.includes('?')) score += 2;
    
    // Length scoring
    if (sentence.length > 50 && sentence.length < 120) score += 2;
    
    return { sentence, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map(item => item.sentence);
}

function generateSimpleHumanSummary(title, content, keywords, concepts) {
  const sentences = content
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => s.length > 40);

  const intro = sentences.slice(0, 3).join(". ");
  const topConcepts = concepts.slice(0, 3);
  
  // Natural, conversational opening
  const openings = [
    "Let me break this down for you.",
    "Here's what this page is really about.",
    "I've gone through this content, and here's the gist.",
    "After reading through everything, here's what matters."
  ];
  const randomOpening = openings[Math.floor(Math.random() * openings.length)];
  
  let summary = `${randomOpening} This page focuses on ${keywords.slice(0, 3).join(", ")}, and it's worth understanding because ${intro}.\n\n`;
  summary += `Now, the main things you should take away from this are:\n\n`;
  
  topConcepts.forEach((concept, idx) => {
    const transitions = ["First off,", "Next,", "Also important,", "Another key point,", "Finally,", "Additionally,"];
    const transition = idx < transitions.length ? transitions[idx] : "Also,";
    summary += `${transition} ${concept}\n\n`;
  });
  
  const conclusion = sentences.slice(-3, -1).join(". ");
  if (conclusion && conclusion.length > 30) {
    summary += `To put it simply: ${conclusion}. That's really what you need to know here.`;
  } else {
    summary += `These are the core ideas presented in this content.`;
  }
  
  return summary;
}

function generateDetailedExplanation(content, concepts) {
  const paragraphs = content
    .split(/\n\n+/)
    .filter(p => p.length > 100)
    .slice(0, 5);

  let explanation = "Here's a more detailed breakdown:\n\n";
  
  if (paragraphs.length > 0) {
    paragraphs.forEach((para, idx) => {
      const sentences = para.split(/[.!?]+/).slice(0, 3).join(". ");
      explanation += `Section ${idx + 1}: ${sentences}.\n\n`;
    });
  } else {
    concepts.forEach((concept, idx) => {
      explanation += `Point ${idx + 1}: ${concept}\n\n`;
    });
  }
  
  return explanation;
}

function extractAdditionalContext(content) {
  const sentences = content
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => s.length > 50);

  const contextual = sentences.filter(s => {
    const lower = s.toLowerCase();
    return (
      /\bfor example\b|\bsuch as\b|\bincluding\b|\bnamely\b/i.test(s) ||
      /\bhowever\b|\bbut\b|\balthough\b|\bwhile\b/i.test(s) ||
      /\btherefore\b|\bthus\b|\bconsequently\b|\bas a result\b/i.test(s)
    );
  });

  return contextual.slice(0, 8);
}

// ================================
// UI DISPLAY FUNCTIONS
// ================================
function displayCurrentPage(page) {
  document.getElementById("current-page-section").style.display = "block";
  document.getElementById("action-buttons").style.display = "grid";

  document.getElementById("current-page-info").innerHTML = `
    <div class="page-info">
      <div class="page-title">${escapeHtml(page.title)}</div>
      <div class="page-url">${escapeHtml(page.url)}</div>
      <div style="margin-top: 8px; color: #6b7280; font-size: 11px;">
        📅 ${page.timestamp} • 📝 ${page.wordCount} words • 📊 Simplified by ${Math.round((page.originalLength - page.simpleSummary.length) / page.originalLength * 100)}%
      </div>
    </div>
  `;

  document.getElementById("keywords-container").innerHTML = `
    <div style="margin-bottom: 12px;">
      ${page.keywords.map(k => `<span class="keyword-tag">${escapeHtml(k)}</span>`).join("")}
    </div>
    <div style="font-size: 12px; color: #6b7280; margin-top: 8px;">
      💡 These are the main topics covered on this page
    </div>
  `;

  const notesHTML = `
    <div style="margin-bottom: 16px;">
      <div style="background: #f0fdf4; padding: 16px; border-radius: 8px; border-left: 4px solid #10b981; margin-bottom: 16px;">
        <div style="font-weight: 600; margin-bottom: 8px; color: #065f46;">📝 Simple Summary:</div>
        <div style="line-height: 1.8; white-space: pre-line;">${escapeHtml(page.simpleSummary)}</div>
      </div>
      
      <div style="background: #dbeafe; padding: 16px; border-radius: 8px; border-left: 4px solid #3b82f6; margin-bottom: 16px;">
        <div style="font-weight: 600; margin-bottom: 8px; color: #1e40af;">📚 Detailed Explanation:</div>
        <div style="line-height: 1.8; white-space: pre-line;">${escapeHtml(page.detailedExplanation)}</div>
      </div>
      
      ${page.keyPoints.length > 0 ? `
        <div style="background: #fef3c7; padding: 16px; border-radius: 8px; border-left: 4px solid #f59e0b;">
          <div style="font-weight: 600; margin-bottom: 8px; color: #92400e;">⭐ Key Points to Remember:</div>
          ${page.keyPoints.map((point, idx) => `
            <div style="margin: 8px 0; padding-left: 12px; border-left: 2px solid #fbbf24;">
              <strong>${idx + 1}.</strong> ${escapeHtml(point)}
            </div>
          `).join("")}
        </div>
      ` : ''}
      
      ${page.additionalContext.length > 0 ? `
        <div style="background: #f3e8ff; padding: 16px; border-radius: 8px; border-left: 4px solid #a855f7; margin-top: 16px;">
          <div style="font-weight: 600; margin-bottom: 8px; color: #6b21a8;">📎 Additional Context:</div>
          ${page.additionalContext.map(context => `
            <div style="margin: 8px 0; padding: 8px; background: white; border-radius: 4px; font-size: 13px;">
              ${escapeHtml(context)}
            </div>
          `).join("")}
        </div>
      ` : ''}
    </div>
  `;

  document.getElementById("notes-container").innerHTML = notesHTML;
}

function showSummary(type) {
  if (type === "current" && !currentPageData) {
    showMessage("⚠️ Please analyze a page first", "error");
    return;
  }
  if (type === "all" && allPages.length === 0) {
    showMessage("⚠️ No pages analyzed yet", "error");
    return;
  }

  let summaryHTML = '';
  
  if (type === "current") {
    summaryHTML = `
      <div class="summary-box">
        <strong style="font-size: 16px; color: #1f2937;">📄 ${escapeHtml(currentPageData.title)}</strong>
        <div style="font-size: 11px; color: #6b7280; margin: 6px 0;">${currentPageData.timestamp}</div>
        
        <div style="margin-top: 16px;">
          <div style="font-weight: 600; color: #059669; margin-bottom: 8px;">Simple Summary:</div>
          <div style="line-height: 1.8; white-space: pre-line; margin-bottom: 16px;">${escapeHtml(currentPageData.simpleSummary)}</div>
          
          <div style="font-weight: 600; color: #2563eb; margin-bottom: 8px;">Detailed Breakdown:</div>
          <div style="line-height: 1.8; white-space: pre-line;">${escapeHtml(currentPageData.detailedExplanation)}</div>
        </div>
      </div>
    `;
  } else {
    summaryHTML = allPages.map((page, idx) => `
      <div class="summary-box" style="margin-bottom: 20px;">
        <strong style="font-size: 15px;">📄 Page ${idx + 1}: ${escapeHtml(page.title)}</strong>
        <div style="font-size: 11px; color: #6b7280; margin: 4px 0;">${page.timestamp}</div>
        <div style="margin-top: 12px; line-height: 1.8; white-space: pre-line;">${escapeHtml(page.simpleSummary)}</div>
      </div>
    `).join("");
  }

  document.getElementById("summary-section").style.display = "block";
  document.getElementById("summary-container").innerHTML = summaryHTML;
}

// ================================
// PDF DOWNLOAD FUNCTION
// ================================
async function downloadAsPDF() {
  if (allPages.length === 0) {
    showMessage("⚠️ No data to download", "error");
    return;
  }

  showLoading("📄 Creating your PDF...");

  // Small delay to ensure jsPDF is ready
  await new Promise(resolve => setTimeout(resolve, 200));

  try {
    // Check if jsPDF is loaded
    console.log('Checking jsPDF availability...');
    if (typeof window.jspdf === 'undefined') {
      throw new Error("PDF library not loaded. Please refresh the side panel and try again.");
    }

    const { jsPDF } = window.jspdf;
    
    if (!jsPDF) {
      throw new Error("jsPDF constructor not found. Please refresh the page.");
    }

    console.log('Creating PDF document...');
    const doc = new jsPDF();
    let y = 20;
    const pageHeight = doc.internal.pageSize.height;
    const pageWidth = doc.internal.pageSize.width;
    const margin = 15;
    const maxWidth = pageWidth - (margin * 2);

    const checkAddPage = (spaceNeeded = 20) => {
      if (y + spaceNeeded > pageHeight - 20) {
        doc.addPage();
        y = 20;
        return true;
      }
      return false;
    };

    const addText = (text, fontSize, color, bold = false) => {
      if (!text) return;
      doc.setFontSize(fontSize);
      doc.setTextColor(color[0], color[1], color[2]);
      doc.setFont(undefined, bold ? 'bold' : 'normal');
      const lines = doc.splitTextToSize(String(text), maxWidth);
      lines.forEach(line => {
        checkAddPage();
        doc.text(line, margin, y);
        y += fontSize * 0.4;
      });
    };

    // Title Page
    doc.setFontSize(22);
    doc.setTextColor(102, 126, 234);
    doc.setFont(undefined, 'bold');
    doc.text("Simplified Page Analysis", margin, y);
    y += 12;

    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.setFont(undefined, 'normal');
    doc.text(`Generated: ${new Date().toLocaleString()}`, margin, y);
    y += 6;
    doc.text(`Total Pages: ${allPages.length}`, margin, y);
    y += 20;

    // Process each page
    console.log(`Processing ${allPages.length} pages...`);
    allPages.forEach((page, index) => {
      console.log(`Adding page ${index + 1}: ${page.title}`);
      checkAddPage(35);

      // Page title
      addText(`${index + 1}. ${page.title}`, 16, [0, 0, 0], true);
      y += 3;

      // URL
      if (page.url) {
        doc.setFontSize(9);
        doc.setTextColor(50, 50, 150);
        doc.setFont(undefined, 'italic');
        const urlLines = doc.splitTextToSize(page.url, maxWidth);
        urlLines.forEach(line => {
          checkAddPage();
          doc.text(line, margin, y);
          y += 4;
        });
        y += 5;
      }

      // Stats
      if (page.timestamp && page.wordCount) {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.setFont(undefined, 'normal');
        doc.text(`${page.timestamp} | ${page.wordCount} words`, margin, y);
        y += 10;
      }

      // Keywords
      if (page.keywords && page.keywords.length > 0) {
        checkAddPage(15);
        addText("Main Topics:", 12, [0, 0, 0], true);
        y += 2;
        addText(page.keywords.join(", "), 10, [30, 64, 175]);
        y += 10;
      }

      // Simple Summary
      if (page.simpleSummary) {
        checkAddPage(20);
        addText("Simple Summary:", 12, [5, 150, 105], true);
        y += 3;
        addText(page.simpleSummary, 10, [40, 40, 40]);
        y += 8;
      }

      // Detailed Explanation
      if (page.detailedExplanation) {
        checkAddPage(20);
        addText("Detailed Explanation:", 12, [37, 99, 235], true);
        y += 3;
        addText(page.detailedExplanation, 10, [40, 40, 40]);
        y += 10;
      }

      // Key Points
      if (page.keyPoints && page.keyPoints.length > 0) {
        checkAddPage(20);
        addText("Key Points:", 12, [245, 158, 11], true);
        y += 3;
        
        page.keyPoints.slice(0, 5).forEach((point, i) => {
          checkAddPage(10);
          addText(`${i + 1}. ${point}`, 9, [60, 60, 60]);
          y += 2;
        });
        y += 8;
      }

      // Additional Context
      if (page.additionalContext && page.additionalContext.length > 0) {
        checkAddPage(20);
        addText("Additional Context:", 12, [168, 85, 247], true);
        y += 3;
        
        page.additionalContext.slice(0, 4).forEach(context => {
          checkAddPage(8);
          addText(`• ${context}`, 9, [60, 60, 60]);
          y += 2;
        });
      }

      // Separator
      y += 15;
      checkAddPage();
      doc.setDrawColor(200);
      doc.line(margin, y, pageWidth - margin, y);
      y += 15;
    });

    console.log('Saving PDF...');
    const fileName = `page-summary-${Date.now()}.pdf`;
    doc.save(fileName);
    
    hideLoading();
    showMessage("✅ PDF downloaded successfully!", "success");
    console.log('PDF download complete!');

  } catch (err) {
    console.error("PDF Error:", err);
    console.error("Error details:", err.message);
    hideLoading();
    showMessage(`❌ PDF Error: ${err.message}`, "error");
  }
}

// ================================
// STORAGE & UTILITY FUNCTIONS
// ================================
function loadAllPages() {
  chrome.storage.local.get(["all_pages"], (res) => {
    if (res.all_pages && res.all_pages.length > 0) {
      allPages = res.all_pages;
      currentPageData = allPages[allPages.length - 1];
      displayCurrentPage(currentPageData);
      hideEmptyState();
      updateStats();
      document.getElementById("action-buttons").style.display = "grid";
    }
  });
}

function updateStats() {
  document.getElementById("pages-count").textContent = allPages.length;
  const totalPoints = allPages.reduce((sum, page) => sum + (page.keyPoints?.length || 0), 0);
  document.getElementById("notes-count").textContent = totalPoints;
}

function clearAllData() {
  if (confirm("Are you sure? This will delete all analyzed pages and summaries.")) {
    chrome.storage.local.clear();
    allPages = [];
    currentPageData = null;
    location.reload();
  }
}

function showLoading(msg) {
  document.getElementById("message-area").innerHTML = `
    <div class="loading">
      <div class="spinner"></div>
      <p>${msg}</p>
    </div>
  `;
}

function hideLoading() {
  document.getElementById("message-area").innerHTML = "";
}

function showMessage(msg, type) {
  document.getElementById("message-area").innerHTML = `<div class="${type}">${msg}</div>`;
  setTimeout(() => {
    document.getElementById("message-area").innerHTML = "";
  }, 5000);
}

function showEmptyState() {
  document.getElementById("empty-state").style.display = "block";
  document.getElementById("current-page-section").style.display = "none";
  document.getElementById("summary-section").style.display = "none";
  document.getElementById("action-buttons").style.display = "none";
}

function hideEmptyState() {
  document.getElementById("empty-state").style.display = "none";
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}