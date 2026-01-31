document.addEventListener('DOMContentLoaded', () => {
  // Main button to open Download Manager
  const openDownloadPageBtn = document.getElementById('openDownloadPageBtn');
  if (openDownloadPageBtn) {
    openDownloadPageBtn.addEventListener('click', () => {
      chrome.tabs.create({
        url: chrome.runtime.getURL('download-page.html')
      });
    });
  }

  // Button to open Review Page
  const openReviewPageBtn = document.getElementById('openReviewPageBtn');
  if (openReviewPageBtn) {
    openReviewPageBtn.addEventListener('click', () => {
      chrome.tabs.create({
        url: chrome.runtime.getURL('review-page.html')
      });
    });
  }

  // Check if Download Manager button exists, if not create it
  const controls = document.querySelector('.controls');
  if (controls && !document.getElementById('openDownloadPageBtn')) {
    const openDownloadPageBtn = document.createElement('button');
    openDownloadPageBtn.id = 'openDownloadPageBtn';
    openDownloadPageBtn.textContent = '📄 Open Download Manager';
    openDownloadPageBtn.className = 'btn-primary';
    openDownloadPageBtn.style.marginTop = '10px';
    openDownloadPageBtn.style.width = '100%';
    openDownloadPageBtn.addEventListener('click', () => {
      chrome.tabs.create({
        url: chrome.runtime.getURL('download-page.html')
      });
    });
    controls.appendChild(openDownloadPageBtn);
  }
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

