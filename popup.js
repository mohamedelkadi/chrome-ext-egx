let isRunning = false;
let extractionState = {
  pagesProcessed: 0,
  totalPages: 0,
  pdfsFound: 0,
  pdfsDownloaded: 0,
  currentPage: 1
};

document.addEventListener('DOMContentLoaded', () => {
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const log = document.getElementById('log');
  
  // Load saved state
  chrome.storage.local.get(['extractionState'], (result) => {
    if (result.extractionState) {
      extractionState = result.extractionState;
      updateUI();
    }
  });
  
  // Add test button functionality
  const testBtn = document.createElement('button');
  testBtn.textContent = 'Test (Find PDFs)';
  testBtn.className = 'btn-secondary';
  testBtn.style.marginTop = '10px';
  testBtn.addEventListener('click', async () => {
    addLog('Running test...', 'info');
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab.url.includes('egx.com.eg')) {
        addLog('Please navigate to an EGX news search page first!', 'error');
        return;
      }
      
      // Send test message with retry
      let retries = 0;
      const sendTestMessage = () => {
        chrome.tabs.sendMessage(tab.id, { action: 'testExtraction' }, (response) => {
          if (chrome.runtime.lastError) {
            if (retries < 2) {
              retries++;
              setTimeout(sendTestMessage, 1000);
            } else {
              addLog('Error: ' + chrome.runtime.lastError.message, 'error');
              addLog('⚠️ Please REFRESH the EGX page (F5) first!', 'error');
            }
          } else if (response) {
            addLog(`Found ${response.newsLinks} news links, ${response.totalPages} pages`, 'info');
            if (response.sampleLink) {
              addLog('Sample link: ' + response.sampleLink.substring(0, 50) + '...', 'info');
            }
          }
        });
      };
      sendTestMessage();
    } catch (error) {
      addLog('Error: ' + error.message, 'error');
    }
  });
  document.querySelector('.controls').appendChild(testBtn);
  
  // Add download specific PDFs button
  const downloadSpecificBtn = document.createElement('button');
  downloadSpecificBtn.textContent = 'Download Specific PDFs';
  downloadSpecificBtn.className = 'btn-secondary';
  downloadSpecificBtn.style.marginTop = '10px';
  downloadSpecificBtn.addEventListener('click', async () => {
    const pdfUrls = [
      "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf",
      "https://www.egx.com.eg/downloads/Bulletins/328653_1.pdf",
      "https://www.egx.com.eg/downloads/Bulletins/332706_1.pdf",
      "https://www.egx.com.eg/downloads/Bulletins/332707_1.pdf",
      "https://www.egx.com.eg/downloads/Bulletins/332710_1.pdf"
    ];
    
    addLog(`Starting download of ${pdfUrls.length} PDFs...`, 'info');
    downloadSpecificBtn.disabled = true;
    
    // Use background script (different fingerprint)
    for (let i = 0; i < pdfUrls.length; i++) {
      const url = pdfUrls[i];
      const filename = url.split('/').pop();
      
      try {
        chrome.runtime.sendMessage({
          type: 'downloadPDF',
          url: url,
          filename: filename
        }, (response) => {
          if (chrome.runtime.lastError) {
            addLog(`❌ Error: ${filename} - ${chrome.runtime.lastError.message}`, 'error');
            console.error(`Download error for ${filename}:`, chrome.runtime.lastError);
          } else if (response && response.success) {
            addLog(`✅ Download started: ${filename} (ID: ${response.downloadId})`, 'success');
            console.log(`Download initiated: ${filename}`, response);
          } else {
            addLog(`⚠️ Unknown response for ${filename}`, 'info');
            console.log('Download response:', response);
          }
        });
        
        // Wait between downloads (3-5 seconds)
        if (i < pdfUrls.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 3000 + Math.random() * 2000));
        }
      } catch (error) {
        addLog(`Error: ${error.message}`, 'error');
      }
    }
    
    addLog('All download requests sent!', 'success');
    downloadSpecificBtn.disabled = false;
  });
  document.querySelector('.controls').appendChild(downloadSpecificBtn);
  
  // Add button to download from open PDF tabs
  const downloadFromTabsBtn = document.createElement('button');
  downloadFromTabsBtn.textContent = '🤖 Download from Open PDF Tabs';
  downloadFromTabsBtn.className = 'btn-secondary';
  downloadFromTabsBtn.style.marginTop = '10px';
  downloadFromTabsBtn.addEventListener('click', async () => {
    addLog('🔍 Finding open PDF tabs...', 'info');
    downloadFromTabsBtn.disabled = true;
    
    try {
      // Get all tabs
      const tabs = await chrome.tabs.query({});
      
      // Filter tabs with EGX PDF URLs
      const pdfTabs = tabs.filter(tab => 
        tab.url && 
        tab.url.includes('egx.com.eg') && 
        tab.url.includes('.pdf')
      );
      
      if (pdfTabs.length === 0) {
        addLog('❌ No PDF tabs found! Open PDFs in tabs first.', 'error');
        downloadFromTabsBtn.disabled = false;
        return;
      }
      
      addLog(`✅ Found ${pdfTabs.length} PDF tab(s). Starting downloads...`, 'success');
      
      // Download from each tab using background script
      for (let i = 0; i < pdfTabs.length; i++) {
        const tab = pdfTabs[i];
        const filename = tab.url.split('/').pop();
        
        chrome.runtime.sendMessage({
          type: 'downloadPDF',
          url: tab.url,
          filename: filename
        }, (response) => {
          if (chrome.runtime.lastError) {
            addLog(`❌ Error: ${filename} - ${chrome.runtime.lastError.message}`, 'error');
          } else if (response && response.success) {
            addLog(`✅ Downloading: ${filename}...`, 'success');
          }
        });
        
        // Wait between downloads (1-2 seconds)
        if (i < pdfTabs.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 1000));
        }
      }
      
      addLog(`✅ Download requests sent for ${pdfTabs.length} PDF(s)!`, 'success');
    } catch (error) {
      addLog(`Error: ${error.message}`, 'error');
    }
    
    downloadFromTabsBtn.disabled = false;
  });
  document.querySelector('.controls').appendChild(downloadFromTabsBtn);
  
  // Add button to open download page
  const openDownloadPageBtn = document.createElement('button');
  openDownloadPageBtn.textContent = '📄 Open Download Manager';
  openDownloadPageBtn.className = 'btn-primary';
  openDownloadPageBtn.style.marginTop = '10px';
  openDownloadPageBtn.style.width = '100%';
  openDownloadPageBtn.addEventListener('click', () => {
    chrome.tabs.create({
      url: chrome.runtime.getURL('download-page.html')
    });
  });
  document.querySelector('.controls').appendChild(openDownloadPageBtn);
  
  startBtn.addEventListener('click', async () => {
    if (isRunning) return;
    
    isRunning = true;
    startBtn.disabled = true;
    stopBtn.disabled = false;
    updateStatus('running', 'Extracting...');
    addLog('Starting PDF extraction...', 'info');
    
    try {
      // Get current tab
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab.url.includes('egx.com.eg')) {
        addLog('Please navigate to an EGX news search page first!', 'error');
        resetState();
        return;
      }
      
      // Content script should be auto-injected via manifest
      // Send message with retry logic
      let retries = 0;
      const maxRetries = 2;
      
      const sendMessage = () => {
        chrome.tabs.sendMessage(tab.id, {
          action: 'startExtraction',
          options: {
            autoDownload: document.getElementById('autoDownload').checked,
            openPages: document.getElementById('openPages').checked
          }
        }, (response) => {
          if (chrome.runtime.lastError) {
            if (retries < maxRetries) {
              retries++;
              addLog(`Retrying... (${retries}/${maxRetries})`, 'info');
              setTimeout(sendMessage, 1000);
            } else {
              addLog('Error: ' + chrome.runtime.lastError.message, 'error');
              addLog('⚠️ Please REFRESH the EGX page (F5) and try again', 'error');
              addLog('The content script needs the page to be reloaded', 'info');
              resetState();
            }
          } else if (response && response.success) {
            addLog('Extraction started successfully!', 'success');
          } else {
            addLog('Extraction started', 'success');
          }
        });
      };
      
      sendMessage();
    } catch (error) {
      addLog('Error: ' + error.message, 'error');
      resetState();
    }
  });
  
  stopBtn.addEventListener('click', () => {
    isRunning = false;
    startBtn.disabled = false;
    stopBtn.disabled = true;
    updateStatus('idle', 'Stopped');
    addLog('Extraction stopped by user', 'info');
    
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      chrome.tabs.sendMessage(tabs[0].id, { action: 'stopExtraction' });
    });
  });
  
  // Export button functionality
  const exportBtn = document.getElementById('exportBtn');
  exportBtn.addEventListener('click', async () => {
    chrome.storage.local.get(['allPdfLinks', 'pdfLinksJson', 'pdfLinksCsv', 'pdfLinksText'], (result) => {
      if (!result.allPdfLinks || result.allPdfLinks.length === 0) {
        addLog('No PDF links found. Run extraction first.', 'error');
        return;
      }
      
      // Download JSON
      const jsonBlob = new Blob([result.pdfLinksJson || JSON.stringify(result.allPdfLinks, null, 2)], { type: 'application/json' });
      const jsonUrl = URL.createObjectURL(jsonBlob);
      const jsonLink = document.createElement('a');
      jsonLink.href = jsonUrl;
      jsonLink.download = `egx-pdf-links-${new Date().toISOString().split('T')[0]}.json`;
      jsonLink.click();
      
      // Download CSV
      setTimeout(() => {
        const csvBlob = new Blob([result.pdfLinksCsv || ''], { type: 'text/csv' });
        const csvUrl = URL.createObjectURL(csvBlob);
        const csvLink = document.createElement('a');
        csvLink.href = csvUrl;
        csvLink.download = `egx-pdf-links-${new Date().toISOString().split('T')[0]}.csv`;
        csvLink.click();
      }, 500);
      
      // Download TXT
      setTimeout(() => {
        const txtBlob = new Blob([result.pdfLinksText || result.allPdfLinks.map(p => p.url).join('\n')], { type: 'text/plain' });
        const txtUrl = URL.createObjectURL(txtBlob);
        const txtLink = document.createElement('a');
        txtLink.href = txtUrl;
        txtLink.download = `egx-pdf-links-${new Date().toISOString().split('T')[0]}.txt`;
        txtLink.click();
      }, 1000);
      
      addLog(`Exported ${result.allPdfLinks.length} PDF links (JSON, CSV, TXT)`, 'success');
    });
  });
  
  // Listen for updates from content script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'extractionUpdate') {
      extractionState = message.state;
      updateUI();
      
      if (message.log) {
        addLog(message.log.message, message.log.type);
      }
      
      if (message.complete) {
        resetState();
        updateStatus('complete', 'Extraction Complete!');
        addLog(`Extraction complete! Found ${extractionState.pdfsFound} PDF links`, 'success');
        addLog('Click "Export PDF Links" to download the list', 'info');
        exportBtn.disabled = false;
      }
    } else if (message.type === 'testResults') {
      if (message.pdfUrl) {
        addLog(`✅ SUCCESS: Found PDF! ${message.pdfUrl}`, 'success');
        addLog(`Total PDFs found: ${message.pdfs.length}`, 'info');
      } else {
        addLog('⚠️ No PDFs found in tested news item', 'info');
      }
    }
  });
});

function updateUI() {
  document.getElementById('pagesCount').textContent = extractionState.pagesProcessed;
  document.getElementById('pdfsCount').textContent = extractionState.pdfsFound;
  document.getElementById('downloadedCount').textContent = extractionState.pdfsDownloaded;
  
  const progress = extractionState.totalPages > 0 
    ? (extractionState.pagesProcessed / extractionState.totalPages) * 100 
    : 0;
  document.getElementById('progressFill').style.width = progress + '%';
  
  // Save state
  chrome.storage.local.set({ extractionState });
}

function updateStatus(type, text) {
  const status = document.getElementById('status');
  status.className = `status ${type}`;
  status.textContent = text;
}

function addLog(message, type = 'info') {
  const log = document.getElementById('log');
  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
  log.appendChild(entry);
  log.scrollTop = log.scrollHeight;
}

function resetState() {
  isRunning = false;
  document.getElementById('startBtn').disabled = false;
  document.getElementById('stopBtn').disabled = true;
  updateStatus('idle', 'Ready');
  
  // Enable export button if there are PDF links
  chrome.storage.local.get(['allPdfLinks'], (result) => {
    if (result.allPdfLinks && result.allPdfLinks.length > 0) {
      document.getElementById('exportBtn').disabled = false;
    }
  });
}

