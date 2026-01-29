// Download page logic - communicates with background script via chrome.runtime
// Since this is an extension page, we can use chrome.runtime directly

let pdfUrls = [];
let pdfStatus = {}; // Track status of each PDF
let allPdfUrls = []; // Store all PDFs (before filtering)
let newsTypes = []; // Store news types for filter dropdown
let currentFilters = { newsType: '', status: '' }; // Current filter values

// Batch processing state
let processState = {
  isProcessing: false,
  isPaused: false,
  isStopped: false,
  currentIndex: 0,
  totalPDFs: 0,
  activeTabs: [], // Track active tab IDs for rate limiting
  batchSize: 3,
  currentPage: 1,
  totalPages: 1,
  autoContinue: false // Whether to auto-continue to next page
};

// Normalize URL for matching (removes protocol to handle http/https mismatch)
function normalizeUrlForMatching(url) {
  if (!url) return url;
  try {
    // Remove http:// or https:// prefix for matching
    const noProtocol = url.replace(/^https?:\/\//i, '');
    // Decode to handle encoding differences (e.g. %20 vs space)
    return decodeURIComponent(noProtocol);
  } catch (e) {
    // Fallback if decoding fails
    return url.replace(/^https?:\/\//i, '');
  }
}

// Find status entry by URL (handles http/https mismatch)
function findStatusByUrl(url) {
  if (!url) return null;
  const normalized = normalizeUrlForMatching(url);
  // Try exact match first
  if (pdfStatus[url]) {
    return { key: url, status: pdfStatus[url] };
  }
  // Try normalized match
  for (const key in pdfStatus) {
    if (normalizeUrlForMatching(key) === normalized) {
      return { key: key, status: pdfStatus[key] };
    }
  }
  return null;
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  // Fetch news types on load (with small delay to ensure DOM is ready)
  setTimeout(() => {
    fetchNewsTypes();
  }, 100);
  // Auto-fetch URLs on load
  fetchUrls();
});

function setupEventListeners() {
  document.getElementById('fetchUrlsBtn').addEventListener('click', fetchUrls);
  document.getElementById('processAllBtn').addEventListener('click', processAll);
  document.getElementById('pauseBtn').addEventListener('click', togglePause);
  document.getElementById('stopBtn').addEventListener('click', stopProcessing);
  document.getElementById('applyFiltersBtn').addEventListener('click', applyFilters);
  document.getElementById('batchSize').addEventListener('change', (e) => {
    processState.batchSize = parseInt(e.target.value) || 3;
  });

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
function sendToBackground(message, callback) {
  console.log('[Download Page] Sending message:', message.type);
  chrome.runtime.sendMessage(message, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[Download Page] Extension error:', chrome.runtime.lastError);
      const errorResponse = {
        type: 'EGX_EXTENSION_RESPONSE',
        action: message.type,
        error: chrome.runtime.lastError.message
      };
      // Call callback if provided
      if (callback) {
        callback({ success: false, error: chrome.runtime.lastError.message });
      } else {
        // Use message handler pattern for backward compatibility
        handleMessage({ data: errorResponse });
      }
    } else {
      console.log('[Download Page] Received response:', response);
      // Call callback if provided
      if (callback) {
        callback(response);
      } else {
        // Use message handler pattern for backward compatibility
        handleMessage({
          data: {
            type: 'EGX_EXTENSION_RESPONSE',
            action: message.type,
            data: response
          }
        });
      }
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

  // Get current filter values
  const newsTypeFilter = document.getElementById('newsTypeFilter').value;
  const statusFilter = document.getElementById('statusFilter').value;

  sendToBackground({
    type: 'fetchUrlsFromEndpoint',
    newsSectorId: newsTypeFilter || null,
    status: statusFilter || null,
    page: processState.currentPage
  });
}

async function fetchNewsTypes() {
  return new Promise((resolve) => {
    console.log('[Download Page] Fetching news types...');
    sendToBackground({
      type: 'fetchNewsTypes'
    }, (response) => {
      console.log('[Download Page] fetchNewsTypes response:', response);
      if (response && response.success) {
        // Handle different response formats
        let typesArray = response.newsTypes;

        // If response.newsTypes is not an array, check if it's an object with items
        if (!Array.isArray(typesArray)) {
          if (typesArray && Array.isArray(typesArray.items)) {
            typesArray = typesArray.items;
          } else if (typesArray && Array.isArray(typesArray.data)) {
            typesArray = typesArray.data;
          } else {
            console.error('[Download Page] Unexpected news types format:', typesArray);
            resolve(response);
            return;
          }
        }

        if (typesArray && typesArray.length > 0) {
          newsTypes = typesArray;
          // Populate dropdown
          const dropdown = document.getElementById('newsTypeFilter');
          if (!dropdown) {
            console.error('[Download Page] newsTypeFilter dropdown not found!');
            resolve(response);
            return;
          }

          // Clear existing options except "All"
          dropdown.innerHTML = '<option value="">All</option>';

          // Sort by code for better UX
          const sorted = newsTypes.sort((a, b) => {
            const codeA = parseInt(a.news_type_code) || 0;
            const codeB = parseInt(b.news_type_code) || 0;
            return codeA - codeB;
          });

          sorted.forEach(type => {
            const option = document.createElement('option');
            option.value = type.news_type_code;
            const displayName = type.news_type_en_name || type.name || `Type ${type.news_type_code}`;
            option.textContent = `${type.news_type_code} - ${displayName}`;
            dropdown.appendChild(option);
          });
          console.log(`[Download Page] ✅ Loaded ${newsTypes.length} news types into dropdown`);
        } else {
          console.warn('[Download Page] No news types found in response');
        }
      } else {
        console.error('[Download Page] Failed to fetch news types:', response?.error || 'Unknown error');
      }
      resolve(response);
    });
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

  if (data && data.success && data.urlsWithIds && Array.isArray(data.urlsWithIds)) {
    console.log(`[Download Page] Successfully fetched ${data.urlsWithIds.length} URLs`);

    // Store all PDFs (before filtering)
    allPdfUrls = data.urlsWithIds.map(item => item.url);
    pdfStatus = {};

    // Initialize status for each PDF with metadata
    // Initialize status for each PDF with metadata
    data.urlsWithIds.forEach(item => {
      let initialStatus = 'pending';
      let isDownloaded = false;
      let isUploaded = false;
      let errorMsg = null;

      if (item.apiStatus === 'failed') {
        initialStatus = 'failed';
        errorMsg = 'Failed (from API)';
      } else if (item.apiStatus === 'completed') {
        initialStatus = 'uploaded';
        isDownloaded = true;
        isUploaded = true;
      }

      pdfStatus[item.url] = {
        status: initialStatus,
        downloaded: isDownloaded,
        uploaded: isUploaded,
        error: errorMsg,
        newsSectorId: item.newsSectorId,
        recordId: item.recordId,
        apiStatus: item.apiStatus || 'pending',
        scrappedPdfFileUrl: item.scrappedPdfFileUrl || null
      };
    });

    // Store all PDFs and render (no need to call applyFilters since fetchUrls already uses current filter values)
    pdfUrls = allPdfUrls;

    // Update pagination info
    if (data.page) processState.currentPage = data.page;
    if (data.totalPages) processState.totalPages = data.totalPages;

    renderPDFList();
    updateStatusBar();
  } else if (data && data.success && data.urls && Array.isArray(data.urls)) {
    // Fallback for old format
    console.log(`[Download Page] Successfully fetched ${data.urls.length} URLs (old format)`);
    allPdfUrls = data.urls;
    pdfUrls = data.urls;
    pdfStatus = {};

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
      ${status.scrappedPdfFileUrl ? `<div class="pdf-drive-link" style="margin-top: 8px; font-size: 12px;"><a href="${status.scrappedPdfFileUrl}" target="_blank" style="color: #2196F3; text-decoration: none;">📎 View on Google Drive</a></div>` : ''}
      <div class="pdf-actions">
        <button class="btn-secondary btn-open" data-url="${url.replace(/"/g, '&quot;')}">
          ${status.downloaded ? 'Open' : 'Open & Download'}
        </button>
        <button class="btn-upload btn-upload-single" data-url="${url.replace(/"/g, '&quot;')}" ${!status.downloaded || status.uploaded ? 'disabled' : ''}>
          ${status.uploaded ? 'Uploaded' : 'Upload'}
        </button>
      </div>
      ${status.status === 'downloading' || status.status === 'uploading' ? '<div class="progress-bar"><div class="progress-fill" style="width: ' + (status.progress || 0) + '%"></div></div>' : ''}
    `;

    // Add event listeners
    const openBtn = li.querySelector('.btn-open');
    const uploadBtn = li.querySelector('.btn-upload-single');

    openBtn.addEventListener('click', () => openPDF(url));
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
    'failed': '❌'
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
    'failed': 'Failed',
    'error': 'Error'
  };
  return texts[status.status] || 'Pending';
}

function openPDF(url) {
  window.open(url, '_blank');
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

async function processAll() {
  if (pdfUrls.length === 0) return;

  // Get batch size from input (used as rate limiter for concurrent tabs)
  processState.batchSize = parseInt(document.getElementById('batchSize').value) || 3;

  // Get auto-continue setting
  processState.autoContinue = document.getElementById('autoContinue').checked;

  // Find PDFs that need processing (download or upload)
  const toProcess = pdfUrls.filter(url => {
    const statusEntry = findStatusByUrl(url);
    if (!statusEntry) return true; // Needs download
    const status = statusEntry.status;
    return !status.downloaded || (status.downloaded && !status.uploaded);
  });

  if (toProcess.length === 0) {
    alert('All PDFs are already downloaded and uploaded!');
    return;
  }

  // Initialize state
  processState.isProcessing = true;
  processState.isPaused = false;
  processState.isStopped = false;
  processState.currentIndex = 0;
  processState.totalPDFs = toProcess.length;
  processState.activeTabs = [];

  // Show process controls
  document.getElementById('processControls').style.display = 'flex';
  document.getElementById('processAllBtn').disabled = true;

  // Start processing
  await processSequentially(toProcess);
}

async function processSequentially(pdfList) {
  for (let i = 0; i < pdfList.length; i++) {
    if (processState.isStopped) break;

    // Wait if paused
    while (processState.isPaused && !processState.isStopped) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    if (processState.isStopped) break;

    const url = pdfList[i];
    processState.currentIndex = i + 1;
    const remaining = pdfList.length - processState.currentIndex;

    // Check current status
    const statusEntry = findStatusByUrl(url);
    // Only download if not already downloaded AND not failed (don't retry failed downloads)
    const needsDownload = (!statusEntry || !statusEntry.status.downloaded) &&
      (!statusEntry || statusEntry.status.status !== 'error');
    const needsUpload = statusEntry && statusEntry.status.downloaded && !statusEntry.status.uploaded;

    // Download if needed (skip if already failed)
    if (needsDownload) {
      updateProcessStatus(`Processing ${processState.currentIndex}/${processState.totalPDFs}: Downloading... (${remaining} remaining)`);

      // Wait if we're at the tab limit (rate limiting)
      await waitForTabSlot();

      if (processState.isStopped) break;

      // Open tab for this PDF (triggers auto-download)
      await openSingleTab(url);

      // Wait for download to complete
      await waitForDownloadsToComplete([url]);
    }

    // Upload if needed (and download completed successfully)
    if (!processState.isStopped) {
      const currentStatus = findStatusByUrl(url);
      // Only upload if download completed successfully (not if it failed)
      if (currentStatus && currentStatus.status.downloaded && !currentStatus.status.uploaded && currentStatus.status.status !== 'error') {
        updateProcessStatus(`Processing ${processState.currentIndex}/${processState.totalPDFs}: Uploading... (${remaining} remaining)`);

        // Upload single PDF
        await uploadSingleFile(url);

        // Wait for upload to complete
        await waitForUploadsToComplete([url]);
      } else if (currentStatus && currentStatus.status.status === 'error') {
        console.log(`[Download Page] Skipping upload for ${url} due to download error: ${currentStatus.status.error}`);
      }
    }
  }

  // Cleanup
  if (!processState.isStopped) {
    updateProcessStatus('Page complete! Closing tabs...');

    // Close all open tabs
    await closeAllTabs();

    // Check if we should continue to next page
    if (processState.autoContinue && processState.currentPage < processState.totalPages) {
      updateProcessStatus(`Loading next page (${processState.currentPage + 1}/${processState.totalPages})...`);
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Increment page and fetch next batch
      processState.currentPage++;
      await fetchUrls();

      // Wait for URLs to be loaded
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Continue processing
      if (pdfUrls.length > 0) {
        const toProcess = pdfUrls.filter(url => {
          const statusEntry = findStatusByUrl(url);
          if (!statusEntry) return true;
          const status = statusEntry.status;
          return !status.downloaded || (status.downloaded && !status.uploaded);
        });

        if (toProcess.length > 0) {
          processState.currentIndex = 0;
          processState.totalPDFs = toProcess.length;
          await processSequentially(toProcess);
          return; // Don't call finishProcessing yet
        }
      }
    }

    updateProcessStatus('All done!');
    setTimeout(() => finishProcessing(), 2000);
  } else {
    finishProcessing();
  }
}

// Wait until we have a slot available (respecting batchSize limit)
async function waitForTabSlot() {
  while (processState.activeTabs.length >= processState.batchSize && !processState.isStopped) {
    // Clean up closed tabs
    await cleanupClosedTabs();
    if (processState.activeTabs.length < processState.batchSize) break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
}

// Clean up closed tabs from activeTabs array
async function cleanupClosedTabs() {
  const validTabs = [];
  const checkPromises = processState.activeTabs.map(tabId => {
    return new Promise((resolve) => {
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError) {
          // Tab was closed or doesn't exist
          resolve(null);
        } else {
          resolve(tabId);
        }
      });
    });
  });

  const results = await Promise.all(checkPromises);
  processState.activeTabs = results.filter(id => id !== null);
}

// Open a single tab and track it
async function openSingleTab(url) {
  return new Promise((resolve) => {
    sendToBackground({
      type: 'openSingleTab',
      url: url
    }, (response) => {
      if (response && response.tabId) {
        processState.activeTabs.push(response.tabId);
      }
      resolve(response);
    });
  });
}

// Upload a single PDF file
async function uploadSingleFile(url) {
  // Update status to uploading
  const statusEntry = findStatusByUrl(url);
  if (statusEntry) {
    statusEntry.status.status = 'uploading';
    statusEntry.status.progress = 0;
  }
  renderPDFList();

  return new Promise((resolve) => {
    sendToBackground({
      type: 'uploadPDF',
      url: url,
      filename: getFileNameFromUrl(url)
    }, (response) => {
      // Update status based on result
      const statusEntry = findStatusByUrl(url);
      if (statusEntry) {
        if (response && response.success) {
          statusEntry.status.status = 'uploaded';
          statusEntry.status.uploaded = true;
          statusEntry.status.progress = 100;
          // Store webViewLink if provided
          if (response.webViewLink) {
            statusEntry.status.scrappedPdfFileUrl = response.webViewLink;
          }
        } else {
          statusEntry.status.status = 'error';
          statusEntry.status.error = response?.error || 'Upload failed';
        }
      }
      renderPDFList();
      updateStatusBar();
      resolve(response);
    });
  });
}

// Helper to get filename from URL
function getFileNameFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    let fileName = pathname.split('/').pop() || 'document.pdf';
    fileName = decodeURIComponent(fileName);
    return fileName;
  } catch (e) {
    return 'document.pdf';
  }
}

function handleDownloadStatus(data) {
  if (data && data.url) {
    // Use normalized URL matching to handle http/https mismatch
    const statusEntry = findStatusByUrl(data.url);
    if (statusEntry) {
      const status = statusEntry.status;
      const statusKey = statusEntry.key;
      const statusBefore = JSON.parse(JSON.stringify(status));
      status.status = data.status;
      status.downloaded = data.status === 'completed';
      status.progress = data.progress || 0;
      status.error = data.error || null;

      renderPDFList();
      updateStatusBar();
    } else {
    }
  } else {
  }
}

function handleUploadStatus(data) {
  if (data && data.url) {
    // Use normalized URL matching to handle http/https mismatch
    const statusEntry = findStatusByUrl(data.url);
    if (statusEntry) {
      const status = statusEntry.status;
      status.status = data.status;
      status.uploaded = data.status === 'uploaded';
      status.progress = data.progress || 0;
      status.error = data.error || null;
      // Store webViewLink if provided
      if (data.webViewLink) {
        status.scrappedPdfFileUrl = data.webViewLink;
      }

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

// Batch processing helper functions
async function openBatchTabs(urls) {
  return new Promise((resolve) => {
    sendToBackground({
      type: 'openBatchTabs',
      urls: urls
    }, (response) => {
      resolve(response);
    });
  });
}

async function waitForDownloadsToComplete(urls, timeout = 30000) {
  const startTime = Date.now();
  const maxWaitTime = timeout; // Reduced from 60s to 30s to prevent long waits

  // Track when each download started (for stuck detection)
  const downloadStartTimes = new Map();
  urls.forEach(url => {
    const statusEntry = findStatusByUrl(url);
    if (statusEntry && statusEntry.status.status === 'downloading') {
      downloadStartTimes.set(url, Date.now());
    }
  });

  while (Date.now() - startTime < maxWaitTime) {
    if (processState.isStopped) break;

    // Clean up closed tabs periodically
    await cleanupClosedTabs();

    const statusChecks = urls.map(url => {
      const statusEntry = findStatusByUrl(url);
      const elapsed = downloadStartTimes.has(url) ? Date.now() - downloadStartTimes.get(url) : 0;
      return {
        url: url,
        hasStatus: !!statusEntry,
        status: statusEntry?.status?.status,
        downloaded: statusEntry?.status?.downloaded,
        error: statusEntry?.status?.error,
        elapsed: elapsed
      };
    });

    // Check if all downloads are complete (either status='completed' OR downloaded=true)
    const allComplete = urls.every(url => {
      const statusEntry = findStatusByUrl(url);
      if (!statusEntry) return false;
      // Consider complete if status is 'completed' OR downloaded flag is true
      const isComplete = statusEntry.status.status === 'completed' || statusEntry.status.downloaded === true;
      if (statusEntry.status.status === 'completed' && !statusEntry.status.downloaded) {
        // Auto-set downloaded flag if status is completed but flag isn't set
        console.log(`[Download Page] Auto-setting downloaded=true for ${url} (status: completed)`);
        statusEntry.status.downloaded = true;
      }
      return isComplete;
    });

    // Check for errors - if any download failed, we should stop waiting
    const hasError = urls.some(url => {
      const statusEntry = findStatusByUrl(url);
      return statusEntry && (statusEntry.status.status === 'error' || statusEntry.status.status === 'failed');
    });

    // Check for stuck downloads (downloading for more than 20 seconds without progress)
    const hasStuckDownload = urls.some(url => {
      const statusEntry = findStatusByUrl(url);
      const elapsed = downloadStartTimes.get(url) ? Date.now() - downloadStartTimes.get(url) : 0;
      return statusEntry &&
        statusEntry.status.status === 'downloading' &&
        elapsed > 20000 && // 20 seconds
        (!statusEntry.status.progress || statusEntry.status.progress === 0);
    });

    if (hasError || hasStuckDownload) {
      // Mark stuck downloads as errors
      if (hasStuckDownload) {
        urls.forEach(url => {
          const statusEntry = findStatusByUrl(url);
          const elapsed = downloadStartTimes.get(url) ? Date.now() - downloadStartTimes.get(url) : 0;
          if (statusEntry &&
            statusEntry.status.status === 'downloading' &&
            elapsed > 20000 &&
            (!statusEntry.status.progress || statusEntry.status.progress === 0)) {
            console.log(`[Download Page] Marking ${url} as stuck/timed out`);
            statusEntry.status.status = 'error';
            statusEntry.status.error = 'Download stuck or timed out';
            statusEntry.status.downloaded = false;
          }
        });
        renderPDFList();
      }
      // Remove tabs from tracking even on error/stuck
      urls.forEach(() => {
        if (processState.activeTabs.length > 0) {
          processState.activeTabs.shift();
        }
      });
      console.log(`[Download Page] Exiting wait due to ${hasError ? 'error' : 'stuck download'}`);
      return;
    }

    if (allComplete) {
      // Remove completed tabs from tracking
      urls.forEach(() => {
        if (processState.activeTabs.length > 0) {
          processState.activeTabs.shift(); // Remove first tab (FIFO)
        }
      });
      console.log(`[Download Page] All downloads complete for batch`);
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  // Timeout reached - mark incomplete downloads as errors
  console.log(`[Download Page] Timeout reached after ${timeout}ms`);
  urls.forEach(url => {
    const statusEntry = findStatusByUrl(url);
    if (statusEntry && !statusEntry.status.downloaded && statusEntry.status.status !== 'error' && statusEntry.status.status !== 'completed') {
      console.log(`[Download Page] Marking ${url} as timeout (status: ${statusEntry.status.status})`);
      statusEntry.status.status = 'error';
      statusEntry.status.error = 'Download timeout';
      statusEntry.status.downloaded = false;
    }
  });
  renderPDFList();
}

async function waitForUploadsToComplete(urls, timeout = 120000) {
  const startTime = Date.now();
  while (Date.now() - startTime < timeout) {
    if (processState.isStopped) break;

    const allComplete = urls.every(url => {
      const statusEntry = findStatusByUrl(url);
      return statusEntry && (statusEntry.status.uploaded || statusEntry.status.error);
    });

    if (allComplete) return;

    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

async function uploadBatchFiles(urls) {
  // Update status to uploading for all URLs in batch
  urls.forEach(url => {
    const statusEntry = findStatusByUrl(url);
    if (statusEntry) {
      statusEntry.status.status = 'uploading';
      statusEntry.status.progress = 0;
    }
  });
  renderPDFList();

  return new Promise((resolve) => {
    sendToBackground({
      type: 'uploadAllPDFs',
      urls: urls
    }, (response) => {
      // Update status based on results
      if (response && response.results) {
        response.results.forEach((result, index) => {
          const url = urls[index];
          const statusEntry = findStatusByUrl(url);
          if (statusEntry) {
            if (result.success) {
              statusEntry.status.status = 'uploaded';
              statusEntry.status.uploaded = true;
              statusEntry.status.progress = 100;
            } else {
              statusEntry.status.status = 'error';
              statusEntry.status.error = result.error || 'Upload failed';
            }
          }
        });
        renderPDFList();
        updateStatusBar();
      }
      resolve(response);
    });
  });
}

function togglePause() {
  processState.isPaused = !processState.isPaused;
  const btn = document.getElementById('pauseBtn');
  if (processState.isPaused) {
    btn.innerHTML = '<span>▶️</span> Resume';
    const remaining = processState.pendingDownloads.length + processState.pendingUploads.length;
    updateProcessStatus(`Paused... (${remaining} remaining)`);
  } else {
    btn.innerHTML = '<span>⏸️</span> Pause';
    const remaining = processState.pendingDownloads.length + processState.pendingUploads.length;
    updateProcessStatus(`Processing... (${remaining} remaining)`);
  }
}

function stopProcessing() {
  processState.isStopped = true;
  processState.isPaused = false;
  finishProcessing();
}

function finishProcessing() {
  processState.isProcessing = false;
  processState.isPaused = false;
  processState.isStopped = false;
  processState.currentIndex = 0;
  processState.totalPDFs = 0;
  processState.activeTabs = [];

  document.getElementById('processControls').style.display = 'none';
  document.getElementById('processAllBtn').disabled = false;
  updateProcessStatus('');
}

async function closeAllTabs() {
  return new Promise((resolve) => {
    // Query all tabs with EGX URLs
    chrome.tabs.query({}, (tabs) => {
      const egxTabs = tabs.filter(tab =>
        tab.url && (tab.url.includes('egx.com.eg') || tab.url.includes('.pdf'))
      );

      if (egxTabs.length > 0) {
        console.log(`[Download Page] Closing ${egxTabs.length} tabs`);
        const closePromises = egxTabs.map(tab => {
          return new Promise((resolveClose) => {
            chrome.tabs.remove(tab.id, () => {
              if (chrome.runtime.lastError) {
                console.error('[Download Page] Error closing tab:', chrome.runtime.lastError);
              }
              resolveClose();
            });
          });
        });

        Promise.all(closePromises).then(() => {
          processState.activeTabs = [];
          resolve();
        });
      } else {
        resolve();
      }
    });
  });
}

function updateProcessStatus(message) {
  document.getElementById('processStatus').textContent = message;
}

function applyFilters() {
  // Get current filter values
  const newsTypeFilter = document.getElementById('newsTypeFilter').value;
  const statusFilter = document.getElementById('statusFilter').value;

  // Store current filters
  currentFilters.newsType = newsTypeFilter;
  currentFilters.status = statusFilter;

  // Fetch new data from API with filter parameters (instead of filtering existing data)
  fetchUrls();
}

function updateStatusBar() {
  // Count only filtered/visible PDFs
  const total = pdfUrls.length;
  const downloaded = pdfUrls.filter(url => {
    const statusEntry = findStatusByUrl(url);
    return statusEntry && statusEntry.status.downloaded;
  }).length;
  const uploaded = pdfUrls.filter(url => {
    const statusEntry = findStatusByUrl(url);
    return statusEntry && statusEntry.status.uploaded;
  }).length;
  const pending = total - downloaded;

  // Update counts with page info
  const pageInfo = processState.totalPages > 1 ? ` (Page ${processState.currentPage}/${processState.totalPages})` : '';
  document.getElementById('totalCount').textContent = `${total}${pageInfo}`;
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
window.uploadPDF = uploadPDF;

