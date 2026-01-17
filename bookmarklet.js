// Bookmarklet version - runs without extension, harder to detect
// Create a bookmark with this code as the URL (minified)

javascript:(function(){
  // Extract PDF links from current page
  function findPDFLinks() {
    const pdfLinks = [];
    const seenUrls = new Set();
    
    // Look for PDF links
    const selectors = [
      'a[href$=".pdf"]',
      'a[href*=".pdf"]',
      'a[href*="/downloads/"]',
      'a[href*="/Bulletins/"]'
    ];
    
    selectors.forEach(selector => {
      document.querySelectorAll(selector).forEach(link => {
        const href = link.getAttribute('href') || link.href;
        if (href) {
          const absoluteUrl = href.startsWith('http') ? href : new URL(href, window.location.origin).href;
          if (!seenUrls.has(absoluteUrl)) {
            seenUrls.add(absoluteUrl);
            pdfLinks.push({
              url: absoluteUrl,
              text: link.textContent.trim(),
              newsUrl: window.location.href,
              newsId: window.location.href.match(/NewsID=(\d+)/)?.[1] || 'unknown'
            });
          }
        }
      });
    });
    
    // Also check all links
    document.querySelectorAll('a[href]').forEach(link => {
      const href = link.getAttribute('href');
      const text = link.textContent.toLowerCase();
      if (href && (href.includes('.pdf') || href.includes('/downloads/') || text.includes('pdf'))) {
        const absoluteUrl = href.startsWith('http') ? href : new URL(href, window.location.origin).href;
        if (!seenUrls.has(absoluteUrl)) {
          seenUrls.add(absoluteUrl);
          pdfLinks.push({
            url: absoluteUrl,
            text: link.textContent.trim(),
            newsUrl: window.location.href,
            newsId: window.location.href.match(/NewsID=(\d+)/)?.[1] || 'unknown'
          });
        }
      }
    });
    
    return pdfLinks;
  }
  
  // Find PDFs on current page
  const pdfs = findPDFLinks();
  
  if (pdfs.length > 0) {
    // Create download link
    const data = JSON.stringify(pdfs, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'egx-pdfs-' + new Date().toISOString().split('T')[0] + '.json';
    a.click();
    URL.revokeObjectURL(url);
    
    alert('Found ' + pdfs.length + ' PDF link(s)! Download started.');
    console.log('PDF Links:', pdfs);
  } else {
    alert('No PDF links found on this page.');
  }
})();



