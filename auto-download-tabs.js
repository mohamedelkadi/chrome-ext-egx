// Content script to auto-download PDFs from open tabs
// Inject this into PDF tabs to trigger downloads

(function() {
  'use strict';
  
  // Check if we're on a PDF page
  if (window.location.href.includes('.pdf') && window.location.href.includes('egx.com.eg')) {
    console.log('📄 PDF page detected:', window.location.href);
    
    // Wait for PDF to load
    setTimeout(async () => {
      // Extract filename from URL
      const originalFilename = window.location.href.split('/').pop();
      console.log('📥 Attempting to download:', originalFilename);
      
      try {
        // Fetch the PDF as a blob in the page context (preserves cookies/session)
        const response = await fetch(window.location.href);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        
        const blob = await response.blob();
        console.log('✅ PDF fetched, size:', blob.size, 'bytes');
        
        // Convert blob to data URL to avoid CORS issues with downloads
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = reader.result;
          
          // Send to background script with the data URL
          if (typeof chrome !== 'undefined' && chrome.runtime) {
            chrome.runtime.sendMessage({
              type: 'downloadPDFToDir',
              dataUrl: dataUrl,
              url: window.location.href, // Include the original URL for tracking
              filename: originalFilename
            }, (response) => {
              if (response && response.success) {
                console.log('✅ Download triggered for:', originalFilename);
              } else {
                console.error('❌ Download failed:', response?.error);
              }
            });
          }
        };
        reader.readAsDataURL(blob);
        
      } catch (error) {
        console.error('❌ Failed to fetch PDF:', error);
        
        // Fallback: try direct URL download
        if (typeof chrome !== 'undefined' && chrome.runtime) {
          chrome.runtime.sendMessage({
            type: 'downloadPDFToDir',
            url: window.location.href,
            filename: originalFilename
          }, (response) => {
            if (response && response.success) {
              console.log('✅ Fallback download triggered for:', originalFilename);
            } else {
              console.error('❌ Fallback download failed:', response?.error);
            }
          });
        }
      }
    }, 2000); // Wait 2 seconds for PDF to load
  }
})();


