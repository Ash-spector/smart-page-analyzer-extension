console.log('Smart Page Analyzer loaded');

// Listen for keywords from sidepanel
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'HIGHLIGHT_KEYWORDS') {
    highlightKeywords(msg.keywords);
  }
});

function highlightKeywords(keywords) {
  keywords.forEach(keyword => {
    if (keyword.length < 3) return;

    const regex = new RegExp(`\\b(${keyword})\\b`, 'gi');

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

function walkTextNodes(element, callback) {
  const walker = document.createTreeWalker(
    element,
    NodeFilter.SHOW_TEXT,
    null
  );

  let node;
  while (node = walker.nextNode()) {
    if (
      node.parentElement &&
      !['SCRIPT', 'STYLE'].includes(node.parentElement.tagName)
    ) {
      callback(node);
    }
  }
}
