console.log('Smart Page Analyzer content script loaded');

// Listen for keywords from sidepanel
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'HIGHLIGHT_KEYWORDS') {
    try {
      highlightKeywords(msg.keywords);
      sendResponse({ success: true });
    } catch (error) {
      console.error('Highlight error:', error);
      sendResponse({ success: false, error: error.message });
    }
  }
  return true; // Keep message channel open
});

function highlightKeywords(keywords) {
  // Remove existing highlights
  document.querySelectorAll('.auto-keyword-highlight').forEach(el => {
    const parent = el.parentNode;
    parent.replaceChild(document.createTextNode(el.textContent), el);
    parent.normalize();
  });

  keywords.forEach(keyword => {
    if (keyword.length < 3) return;

    const regex = new RegExp(`\\b(${escapeRegex(keyword)})\\b`, 'gi');

    walkTextNodes(document.body, node => {
      if (regex.test(node.textContent)) {
        const span = document.createElement('span');
        span.innerHTML = node.textContent.replace(
          regex,
          `<mark class="auto-keyword-highlight">$1</mark>`
        );
        node.parentNode.replaceChild(span, node);
      }
    });
  });
}

function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function walkTextNodes(element, callback) {
  const walker = document.createTreeWalker(
    element,
    NodeFilter.SHOW_TEXT,
    null
  );

  let node;
  const nodes = [];
  while (node = walker.nextNode()) {
    if (
      node.parentElement &&
      !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(node.parentElement.tagName)
    ) {
      nodes.push(node);
    }
  }
  
  nodes.forEach(callback);
}