// Content script to auto-download PDFs from open tabs
// Inject this into PDF tabs to trigger downloads

(function() {
  'use strict';
  
  // Check if we're on a PDF page
  if (window.location.href.includes('.pdf') && window.location.href.includes('egx.com.eg')) {
    console.log('📄 PDF page detected:', window.location.href);
    
    // Wait for PDF to load
    setTimeout(() => {
      // Method 1: Trigger download via link click
      const filename = window.location.href.split('/').pop();
      console.log('📥 Attempting to download:', filename);
      
      // Create download link
      const link = document.createElement('a');
      link.href = window.location.href;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      
      // Click it
      link.click();
      
      // Clean up
      setTimeout(() => {
        document.body.removeChild(link);
      }, 1000);
      
      console.log('✅ Download triggered for:', filename);
      
      // Also notify background script
      if (typeof chrome !== 'undefined' && chrome.runtime) {
        chrome.runtime.sendMessage({
          type: 'pdfTabOpened',
          url: window.location.href,
          filename: filename
        });
      }
    }, 2000); // Wait 2 seconds for PDF to load
  }
})();


