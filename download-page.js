// Download page logic - communicates with background script via chrome.runtime
// Since this is an extension page, we can use chrome.runtime directly

let pdfUrls = [];
let pdfStatus = {}; // Track status of each PDF

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  // Auto-fetch URLs on load
  fetchUrls();
});

function setupEventListeners() {
  document.getElementById('fetchUrlsBtn').addEventListener('click', fetchUrls);
  document.getElementById('openAllTabsBtn').addEventListener('click', openAllInTabs);
  document.getElementById('downloadFromTabsBtn').addEventListener('click', downloadFromTabs);
  document.getElementById('uploadAllBtn').addEventListener('click', uploadAll);
  
  // Listen for messages from background script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'EGX_EXTENSION_RESPONSE') {
      handleMessage({ data: message });
    }
  });
  
  // Request initial status update
  requestStatusUpdate();
  
  // Periodic status updates
  setInterval(requestStatusUpdate, 2000);
}

// Communication with background script
function sendToBackground(message) {
  console.log('[Download Page] Sending message:', message.type);
  chrome.runtime.sendMessage(message, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[Download Page] Extension error:', chrome.runtime.lastError);
      handleMessage({
        data: {
          type: 'EGX_EXTENSION_RESPONSE',
          action: message.type,
          error: chrome.runtime.lastError.message
        }
      });
    } else {
      console.log('[Download Page] Received response:', response);
      handleMessage({
        data: {
          type: 'EGX_EXTENSION_RESPONSE',
          action: message.type,
          data: response
        }
      });
    }
  });
}

function handleMessage(event) {
  // Only handle messages from our extension
  if (event.data && event.data.type === 'EGX_EXTENSION_RESPONSE') {
    const { action, data, error } = event.data;
    console.log('[Download Page] Handling message:', action, { data, error });
    
    switch (action) {
      case 'fetchUrls':
      case 'fetchUrlsFromEndpoint':
        console.log('[Download Page] Calling handleUrlsFetched');
        handleUrlsFetched(data, error);
        break;
      case 'openTabs':
      case 'openAllTabs':
        handleTabsOpened(data, error);
        break;
      case 'downloadPDF':
        handleDownloadPDFResponse(data, error);
        break;
      case 'uploadPDF':
        handleUploadPDFResponse(data, error);
        break;
      case 'downloadStatus':
        handleDownloadStatus(data);
        break;
      case 'uploadStatus':
        handleUploadStatus(data);
        break;
      default:
        console.log('[Download Page] Unknown action:', action);
    }
  }
}

async function fetchUrls() {
  const loading = document.getElementById('loading');
  const errorMsg = document.getElementById('errorMessage');
  
  loading.style.display = 'block';
  errorMsg.style.display = 'none';
  document.getElementById('pdfList').innerHTML = '';
  
  sendToBackground({
    type: 'fetchUrlsFromEndpoint'
  });
}

function handleUrlsFetched(data, error) {
  console.log('[Download Page] handleUrlsFetched called:', { data, error });
  const loading = document.getElementById('loading');
  loading.style.display = 'none';
  
  if (error) {
    console.error('[Download Page] Error fetching URLs:', error);
    showError(error);
    return;
  }
  
  if (data && data.success && data.urls && Array.isArray(data.urls)) {
    console.log(`[Download Page] Successfully fetched ${data.urls.length} URLs`);
    pdfUrls = data.urls;
    pdfStatus = {};
    
    // Initialize status for each PDF
    pdfUrls.forEach(url => {
      pdfStatus[url] = {
        status: 'pending',
        downloaded: false,
        uploaded: false,
        error: null
      };
    });
    
    renderPDFList();
    updateStatusBar();
    document.getElementById('openAllTabsBtn').disabled = false;
  } else if (data && !data.success) {
    console.error('[Download Page] Fetch failed:', data.error);
    showError(data.error || 'Failed to fetch URLs from endpoint');
  } else {
    console.error('[Download Page] Invalid response format:', data);
    showError('Invalid response format from endpoint');
  }
}

function renderPDFList() {
  const list = document.getElementById('pdfList');
  list.innerHTML = '';
  
  pdfUrls.forEach((url, index) => {
    const filename = url.split('/').pop();
    const status = pdfStatus[url] || { status: 'pending', downloaded: false, uploaded: false };
    
    const li = document.createElement('li');
    li.className = 'pdf-item';
    li.dataset.url = url; // Store URL in data attribute
    
    // Escape HTML for display
    const escapedUrl = url.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const escapedFilename = filename.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    
    li.innerHTML = `
      <div class="pdf-header">
        <div class="pdf-name">${index + 1}. ${escapedFilename}</div>
        <div class="pdf-status">
          <div class="status-icon ${status.status}" title="${status.status}">
            ${getStatusIcon(status.status)}
          </div>
          <span>${getStatusText(status)}</span>
        </div>
      </div>
      <div class="pdf-url">${escapedUrl}</div>
      <div class="pdf-actions">
        <button class="btn-secondary btn-open" data-url="${url.replace(/"/g, '&quot;')}">Open</button>
        <button class="btn-primary btn-download" data-url="${url.replace(/"/g, '&quot;')}" ${status.downloaded ? 'disabled' : ''}>
          ${status.downloaded ? 'Downloaded' : 'Download'}
        </button>
        <button class="btn-upload btn-upload-single" data-url="${url.replace(/"/g, '&quot;')}" ${!status.downloaded || status.uploaded ? 'disabled' : ''}>
          ${status.uploaded ? 'Uploaded' : 'Upload'}
        </button>
      </div>
      ${status.status === 'downloading' || status.status === 'uploading' ? '<div class="progress-bar"><div class="progress-fill" style="width: ' + (status.progress || 0) + '%"></div></div>' : ''}
    `;
    
    // Add event listeners
    const openBtn = li.querySelector('.btn-open');
    const downloadBtn = li.querySelector('.btn-download');
    const uploadBtn = li.querySelector('.btn-upload-single');
    
    openBtn.addEventListener('click', () => openPDF(url));
    downloadBtn.addEventListener('click', () => downloadPDF(url));
    uploadBtn.addEventListener('click', () => uploadPDF(url));
    
    list.appendChild(li);
  });
}

function getStatusIcon(status) {
  const icons = {
    'pending': '⏳',
    'downloading': '⬇️',
    'completed': '✅',
    'uploading': '☁️',
    'uploaded': '✅',
    'error': '❌'
  };
  return icons[status] || '⏳';
}

function getStatusText(status) {
  if (status.error) {
    return `Error: ${status.error}`;
  }
  const texts = {
    'pending': 'Pending',
    'downloading': 'Downloading...',
    'completed': 'Downloaded',
    'uploading': 'Uploading...',
    'uploaded': 'Uploaded',
    'error': 'Error'
  };
  return texts[status.status] || 'Pending';
}

function openPDF(url) {
  window.open(url, '_blank');
}

function downloadPDF(url) {
  console.log('[Download Page] Downloading PDF:', url);
  if (!pdfStatus[url]) {
    pdfStatus[url] = { status: 'pending', downloaded: false, uploaded: false, error: null };
  }
  
  pdfStatus[url].status = 'downloading';
  pdfStatus[url].progress = 0;
  renderPDFList();
  
  sendToBackground({
    type: 'downloadPDF',
    url: url
  });
}

function handleDownloadPDFResponse(data, error) {
  console.log('[Download Page] Download response:', { data, error });
  if (error) {
    // Find the URL from the error or data
    const url = data?.url || Object.keys(pdfStatus).find(url => pdfStatus[url].status === 'downloading');
    if (url && pdfStatus[url]) {
      pdfStatus[url].status = 'error';
      pdfStatus[url].error = error;
      renderPDFList();
      updateStatusBar();
    }
    return;
  }
  
  if (data && data.success) {
    const url = data.url || Object.keys(pdfStatus).find(url => pdfStatus[url].status === 'downloading');
    if (url && pdfStatus[url]) {
      pdfStatus[url].status = 'downloading';
      pdfStatus[url].progress = 50;
      renderPDFList();
      updateStatusBar();
      // Status will be updated by download tracker when complete
    }
  }
}

function uploadPDF(url) {
  console.log('[Download Page] Uploading PDF:', url);
  if (!pdfStatus[url]) {
    pdfStatus[url] = { status: 'pending', downloaded: false, uploaded: false, error: null };
  }
  
  pdfStatus[url].status = 'uploading';
  pdfStatus[url].progress = 0;
  renderPDFList();
  
  sendToBackground({
    type: 'uploadPDF',
    url: url
  });
}

function handleUploadPDFResponse(data, error) {
  console.log('[Download Page] Upload response:', { data, error });
  if (error) {
    const url = data?.url || Object.keys(pdfStatus).find(url => pdfStatus[url].status === 'uploading');
    if (url && pdfStatus[url]) {
      pdfStatus[url].status = 'error';
      pdfStatus[url].error = error;
      renderPDFList();
      updateStatusBar();
    }
    return;
  }
  
  if (data && data.success) {
    const url = data.url || Object.keys(pdfStatus).find(url => pdfStatus[url].status === 'uploading');
    if (url && pdfStatus[url]) {
      pdfStatus[url].status = 'uploaded';
      pdfStatus[url].uploaded = true;
      pdfStatus[url].progress = 100;
      renderPDFList();
      updateStatusBar();
    }
  }
}

function openAllInTabs() {
  if (pdfUrls.length === 0) return;
  
  document.getElementById('openAllTabsBtn').disabled = true;
  
  sendToBackground({
    type: 'openAllTabs',
    urls: pdfUrls
  });
}

function downloadFromTabs() {
  sendToBackground({
    type: 'downloadAllOpenPDFs'
  });
}

function uploadAll() {
  const toUpload = pdfUrls.filter(url => {
    const status = pdfStatus[url];
    return status && status.downloaded && !status.uploaded;
  });
  
  if (toUpload.length === 0) {
    alert('No PDFs available for upload');
    return;
  }
  
  sendToBackground({
    type: 'uploadAllPDFs',
    urls: toUpload
  });
}

function handleTabsOpened(data, error) {
  if (error) {
    showError(error);
    return;
  }
  
  document.getElementById('downloadFromTabsBtn').disabled = false;
  document.getElementById('openAllTabsBtn').disabled = false;
}

function handleDownloadStatus(data) {
  if (data && data.url) {
    const status = pdfStatus[data.url];
    if (status) {
      status.status = data.status;
      status.downloaded = data.status === 'completed';
      status.progress = data.progress || 0;
      status.error = data.error || null;
      
      renderPDFList();
      updateStatusBar();
      
      // Enable upload button if any PDFs are downloaded
      const hasDownloaded = Object.values(pdfStatus).some(s => s.downloaded);
      document.getElementById('uploadAllBtn').disabled = !hasDownloaded;
    }
  }
}

function handleUploadStatus(data) {
  if (data && data.url) {
    const status = pdfStatus[data.url];
    if (status) {
      status.status = data.status;
      status.uploaded = data.status === 'uploaded';
      status.progress = data.progress || 0;
      status.error = data.error || null;
      
      renderPDFList();
      updateStatusBar();
    }
  }
}

function requestStatusUpdate() {
  sendToBackground({
    type: 'getStatus'
  });
}

function updateStatusBar() {
  const total = pdfUrls.length;
  const downloaded = Object.values(pdfStatus).filter(s => s.downloaded).length;
  const uploaded = Object.values(pdfStatus).filter(s => s.uploaded).length;
  const pending = total - downloaded;
  
  document.getElementById('totalCount').textContent = total;
  document.getElementById('downloadedCount').textContent = downloaded;
  document.getElementById('uploadedCount').textContent = uploaded;
  document.getElementById('pendingCount').textContent = pending;
}

function showError(message) {
  const errorMsg = document.getElementById('errorMessage');
  errorMsg.textContent = `Error: ${message}`;
  errorMsg.style.display = 'block';
}

// Functions are now called via event listeners, but keep them on window for compatibility
window.openPDF = openPDF;
window.downloadPDF = downloadPDF;
window.uploadPDF = uploadPDF;

