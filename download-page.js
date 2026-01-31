// Download page logic - communicates with background script via chrome.runtime
// Since this is an extension page, we can use chrome.runtime directly

let pdfUrls = [];
let pdfStatus = {}; // Track status of each PDF
let allPdfUrls = []; // Store all PDFs (before filtering)
let newsTypes = []; // Store news types for filter dropdown
let currentFilters = { newsType: '', status: '', reutersCode: '' }; // Current filter values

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

// Promise resolver for fetchUrls (allows awaiting fetch completion)
let fetchUrlsResolver = null;
// When true, next handleUrlsFetched will append to list instead of replacing (for Load more / infinite scroll)
let fetchAppendMode = false;
let loadMoreInProgress = false;
// Cursor for cursor-based API (next_cursor from last response)
let lastNextCursor = null;

// Normalize URL for matching (removes protocol, trailing .pdf, trailing slash; case-insensitive)
function normalizeUrlForMatching(url) {
  if (!url) return url;
  try {
    // Remove http:// or https:// prefix for matching
    let normalized = url.replace(/^https?:\/\//i, '');
    // Remove trailing .pdf or .PDF extension for matching (handles .pdf vs .PDF capitalization)
    normalized = normalized.replace(/\.pdf$/i, '');
    // Remove trailing slash
    normalized = normalized.replace(/\/$/, '');
    // Decode to handle encoding differences (e.g. %20 vs space)
    normalized = decodeURIComponent(normalized);
    // Lowercase so host/path casing (e.g. .PDF vs .pdf, EGX vs egx) never breaks matching
    return normalized.toLowerCase();
  } catch (e) {
    let normalized = url.replace(/^https?:\/\//i, '').replace(/\.pdf$/i, '').replace(/\/$/, '');
    return normalized.toLowerCase();
  }
}

// Get path stem for matching (last path segment without .pdf extension; case-insensitive)
function getPathStem(url) {
  if (!url) return '';
  try {
    const u = new URL(url, 'http://dummy');
    const segment = u.pathname.split('/').filter(Boolean).pop() || '';
    return segment.replace(/\.pdf$/i, '').toLowerCase();
  } catch (e) {
    return '';
  }
}

// Find status entry by URL (handles http/https mismatch and .pdf extension)
function findStatusByUrl(url) {
  if (!url) return null;
  const normalized = normalizeUrlForMatching(url);
  // Try exact match first
  if (pdfStatus[url]) {
    return { key: url, status: pdfStatus[url] };
  }
  // Try normalized match (protocol + trailing .pdf stripped)
  for (const key in pdfStatus) {
    const keyNormalized = normalizeUrlForMatching(key);
    if (keyNormalized === normalized) {
      return { key: key, status: pdfStatus[key] };
    }
  }
  // Fallback: match by path stem (e.g. 332968_1) when API returns URL without .pdf but background sends with .pdf
  const incomingStem = getPathStem(url);
  if (incomingStem) {
    for (const key in pdfStatus) {
      if (getPathStem(key) === incomingStem) {
        return { key: key, status: pdfStatus[key] };
      }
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
  document.getElementById('fetchUrlsBtn').addEventListener('click', () => {
    processState.currentPage = 1;
    fetchUrls();
  });
  document.getElementById('processAllBtn').addEventListener('click', processAll);
  document.getElementById('pauseBtn').addEventListener('click', togglePause);
  document.getElementById('stopBtn').addEventListener('click', stopProcessing);
  document.getElementById('applyFiltersBtn').addEventListener('click', applyFilters);
  document.getElementById('batchSize').addEventListener('change', (e) => {
    processState.batchSize = parseInt(e.target.value) || 3;
  });
  document.getElementById('prevPageBtn').addEventListener('click', () => goToPage(processState.currentPage - 1));
  document.getElementById('nextPageBtn').addEventListener('click', () => goToPage(processState.currentPage + 1));
  document.getElementById('loadMoreBtn').addEventListener('click', loadMore);

  // Infinite scroll: when sentinel is visible, load next page
  const sentinel = document.getElementById('loadMoreSentinel');
  if (sentinel && typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || !entry.isIntersecting) return;
        if (loadMoreInProgress || processState.currentPage >= processState.totalPages) return;
        if (document.getElementById('loading').style.display === 'block') return;
        loadMore();
      },
      { root: null, rootMargin: '200px', threshold: 0 }
    );
    observer.observe(sentinel);
  }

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

async function fetchUrls(options = {}) {
  const loading = document.getElementById('loading');
  const errorMsg = document.getElementById('errorMessage');
  const append = options.append === true;

  fetchAppendMode = append;
  loading.style.display = 'block';
  errorMsg.style.display = 'none';
  if (!append) {
    document.getElementById('pdfList').innerHTML = '';
  }

  // Get current filter values
  const newsTypeFilter = document.getElementById('newsTypeFilter').value;
  const statusFilter = document.getElementById('statusFilter').value;
  const reutersCodeFilter = (document.getElementById('reutersCodeFilter') && document.getElementById('reutersCodeFilter').value.trim()) || '';
  const sequenceIdStartFilter = (document.getElementById('sequenceIdStartFilter') && document.getElementById('sequenceIdStartFilter').value.trim()) || '';
  const sequenceIdEndFilter = (document.getElementById('sequenceIdEndFilter') && document.getElementById('sequenceIdEndFilter').value.trim()) || '';
  const identifierFilter = (document.getElementById('identifierFilter') && document.getElementById('identifierFilter').value.trim()) || '';

  // Create a promise that resolves when handleUrlsFetched is called
  const fetchPromise = new Promise((resolve, reject) => {
    fetchUrlsResolver = { resolve, reject };
    // Timeout after 30 seconds to prevent hanging
    setTimeout(() => {
      if (fetchUrlsResolver) {
        fetchUrlsResolver.reject(new Error('Fetch URLs timeout'));
        fetchUrlsResolver = null;
      }
    }, 30000);
  });

  if (!append) lastNextCursor = null;

  // When identifier is set, fetch single record by identifier (ignore append)
  if (identifierFilter && !append) {
    sendToBackground({
      type: 'fetchPdfByIdentifier',
      identifier: identifierFilter
    }, (response) => {
      handleUrlsFetched(response, response && !response.success ? (response.error || 'Fetch failed') : null);
    });
    return fetchPromise;
  }

  sendToBackground({
    type: 'fetchUrlsFromEndpoint',
    newsSectorId: newsTypeFilter || null,
    status: statusFilter || null,
    reutersCode: reutersCodeFilter || null,
    page: processState.currentPage,
    nextCursor: append ? lastNextCursor : undefined,
    startSequenceId: sequenceIdStartFilter || null,
    endSequenceId: sequenceIdEndFilter || null
  });

  return fetchPromise;
}

function goToPage(page) {
  const pageNum = Math.max(1, Math.min(page, processState.totalPages));
  if (pageNum === processState.currentPage) return;
  processState.currentPage = pageNum;
  fetchUrls();
}

async function loadMore() {
  if (!lastNextCursor && processState.currentPage >= processState.totalPages) return;
  if (loadMoreInProgress) return;
  loadMoreInProgress = true;
  if (!lastNextCursor) processState.currentPage++;
  try {
    await fetchUrls({ append: true });
  } catch (e) {
    loadMoreInProgress = false;
  }
}

function updatePaginationUI() {
  const bar = document.getElementById('paginationBar');
  const info = document.getElementById('paginationInfo');
  const prevBtn = document.getElementById('prevPageBtn');
  const nextBtn = document.getElementById('nextPageBtn');
  const loadMoreContainer = document.getElementById('loadMoreContainer');

  if (processState.currentPage >= 1) {
    if (bar) bar.style.display = 'flex';
    info.textContent = `Page ${processState.currentPage}`;
    prevBtn.disabled = processState.currentPage <= 1;
    nextBtn.disabled = processState.currentPage >= processState.totalPages;
  } else {
    if (bar) bar.style.display = 'none';
  }

  if ((processState.totalPages > 1 && processState.currentPage < processState.totalPages) || lastNextCursor) {
    if (loadMoreContainer) loadMoreContainer.style.display = 'block';
  } else {
    if (loadMoreContainer) loadMoreContainer.style.display = 'none';
  }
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

  // Resolve the fetchUrls promise if it exists
  if (fetchUrlsResolver) {
    if (error) {
      fetchUrlsResolver.reject(error);
    } else {
      fetchUrlsResolver.resolve(data);
    }
    fetchUrlsResolver = null;
  }

  if (error) {
    console.error('[Download Page] Error fetching URLs:', error);
    showError(error);
    loadMoreInProgress = false;
    return;
  }

  if (data && data.success && data.urlsWithIds && Array.isArray(data.urlsWithIds)) {
    console.log(`[Download Page] Successfully fetched ${data.urlsWithIds.length} URLs` + (fetchAppendMode ? ' (append)' : ''));

    const newUrls = data.urlsWithIds.map(item => item.url);
    const newStatus = {};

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

      newStatus[item.url] = {
        status: initialStatus,
        downloaded: isDownloaded,
        uploaded: isUploaded,
        error: errorMsg,
        newsSectorId: item.newsSectorId,
        recordId: item.recordId,
        apiStatus: item.apiStatus || 'pending',
        scrappedPdfFileUrl: item.scrappedPdfFileUrl || null,
        reutersCode: item.reutersCode || null
      };
    });

    if (fetchAppendMode) {
      pdfUrls = [...pdfUrls, ...newUrls];
      pdfStatus = { ...pdfStatus, ...newStatus };
      allPdfUrls = pdfUrls;
      processState.currentPage++;
      fetchAppendMode = false;
      loadMoreInProgress = false;
    } else {
      allPdfUrls = newUrls;
      pdfStatus = newStatus;
      pdfUrls = allPdfUrls;
    }

    // Update pagination info (support cursor API: hasMore, nextCursor)
    lastNextCursor = data.nextCursor != null ? data.nextCursor : null;
    if (data.page != null) processState.currentPage = data.page;
    if (data.totalPages != null) processState.totalPages = data.totalPages;
    if (data.hasMore && (data.totalPages == null || data.totalPages <= 1)) {
      processState.totalPages = Math.max(processState.totalPages, processState.currentPage + 1);
    }

    renderPDFList();
    updateStatusBar();
    updatePaginationUI();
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
    updatePaginationUI();
  } else if (data && !data.success) {
    console.error('[Download Page] Fetch failed:', data.error);
    showError(data.error || 'Failed to fetch URLs from endpoint');
    loadMoreInProgress = false;
  } else {
    console.error('[Download Page] Invalid response format:', data);
    showError('Invalid response format from endpoint');
    loadMoreInProgress = false;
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

    const escapedReuters = (status.reutersCode || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
      ${escapedReuters ? `<div class="pdf-reuters" style="font-size: 12px; color: #333; margin-bottom: 8px;">Reuters: <strong>${escapedReuters}</strong></div>` : ''}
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
  const autoContinueEl = document.getElementById('autoContinue');
  processState.autoContinue = autoContinueEl ? autoContinueEl.checked : false;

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
      
      // Give the download a moment to start, then request status update
      await new Promise(resolve => setTimeout(resolve, 2000));
      requestStatusUpdate();
      await new Promise(resolve => setTimeout(resolve, 500));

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
  const autoContinueCondition = processState.autoContinue && processState.currentPage < processState.totalPages;

  if (!processState.isStopped) {
    updateProcessStatus('Page complete! Closing tabs...');

    // Close all open tabs
    await closeAllTabs();

    // Check if we should continue to next page
    if (processState.autoContinue && processState.currentPage < processState.totalPages) {
      updateProcessStatus(`Loading page ${processState.currentPage + 1}...`);
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Increment page and fetch next batch
      processState.currentPage++;
      await fetchUrls();

      // Wait for URLs to be loaded
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Continue processing
      const toProcessNext = pdfUrls.filter(url => {
        const statusEntry = findStatusByUrl(url);
        if (!statusEntry) return true;
        const status = statusEntry.status;
        return !status.downloaded || (status.downloaded && !status.uploaded);
      });
      if (pdfUrls.length > 0) {
        const toProcess = toProcessNext;
        if (toProcess.length > 0) {
          processState.currentIndex = 0;
          processState.totalPDFs = toProcess.length;
          await processSequentially(toProcess);
          return; // Don't call finishProcessing yet
        }
      }
    } else {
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

// Close the first tracked tab (used after download/upload) and remove it from activeTabs
function closeAndRemoveFirstTab() {
  if (processState.activeTabs.length === 0) return;
  const tabId = processState.activeTabs[0];
  processState.activeTabs.shift();
  chrome.tabs.remove(tabId, () => {
    if (chrome.runtime.lastError) console.error('[Download Page] Error closing tab:', chrome.runtime.lastError);
  });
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
      url: url,
      originalUrl: url // Pass original URL from page list so background can use it for status updates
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

      console.log(`[Download Page] Status updated for ${data.url.slice(0, 60)}...: ${data.status} (${data.progress}%)`);
      renderPDFList();
      updateStatusBar();
    } else {
      // Try to find by filename if URL matching failed
      const filename = data.url.split('/').pop();
      const matchingUrl = Object.keys(pdfStatus).find(url => {
        const urlFilename = url.split('/').pop();
        return normalizeUrlForMatching(urlFilename) === normalizeUrlForMatching(filename);
      });
      
      if (matchingUrl) {
        console.log(`[Download Page] Found status by filename match: ${filename} -> ${matchingUrl.slice(0, 60)}...`);
        const status = pdfStatus[matchingUrl];
        status.status = data.status;
        status.downloaded = data.status === 'completed';
        status.progress = data.progress || 0;
        status.error = data.error || null;
        renderPDFList();
        updateStatusBar();
      } else {
        console.warn(`[Download Page] No status entry found for URL: ${data.url.slice(0, 60)}... (status: ${data.status})`);
      }
    }
  } else {
    console.warn('[Download Page] handleDownloadStatus called without URL:', data);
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
  const downloadInitiated = new Map(); // Track if download was ever initiated
  
  // Initialize tracking for all URLs
  urls.forEach(url => {
    const statusEntry = findStatusByUrl(url);
    if (statusEntry) {
      if (statusEntry.status.status === 'downloading') {
        downloadStartTimes.set(url, Date.now());
        downloadInitiated.set(url, true);
      } else if (statusEntry.status.status === 'pending') {
        // Track pending downloads too - they should start soon
        downloadInitiated.set(url, false);
      }
    } else {
      // No status entry yet - mark as not initiated
      downloadInitiated.set(url, false);
    }
  });

  while (Date.now() - startTime < maxWaitTime) {
    if (processState.isStopped) break;

    // Clean up closed tabs periodically
    await cleanupClosedTabs();

    const statusChecks = urls.map(url => {
      const statusEntry = findStatusByUrl(url);
      const elapsed = downloadStartTimes.has(url) ? Date.now() - downloadStartTimes.get(url) : 0;
      const totalElapsed = Date.now() - startTime;
      
      // Check if download has started (transitioned from pending to downloading)
      if (statusEntry && statusEntry.status.status === 'downloading' && !downloadInitiated.get(url)) {
        downloadStartTimes.set(url, Date.now());
        downloadInitiated.set(url, true);
        console.log(`[Download Page] Download started for ${url} after ${totalElapsed}ms`);
      }
      
      return {
        url: url,
        hasStatus: !!statusEntry,
        status: statusEntry?.status?.status,
        downloaded: statusEntry?.status?.downloaded,
        error: statusEntry?.status?.error,
        elapsed: elapsed,
        totalElapsed: totalElapsed,
        initiated: downloadInitiated.get(url) || false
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

    // Check for downloads that never started (still pending after 10 seconds)
    const hasNeverStarted = urls.some(url => {
      const statusEntry = findStatusByUrl(url);
      const totalElapsed = Date.now() - startTime;
      return statusEntry &&
        statusEntry.status.status === 'pending' &&
        totalElapsed > 10000 && // 10 seconds
        !downloadInitiated.get(url);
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

    if (hasError || hasStuckDownload || hasNeverStarted) {
      // Mark downloads that never started as errors
      if (hasNeverStarted) {
        urls.forEach(url => {
          const statusEntry = findStatusByUrl(url);
          const totalElapsed = Date.now() - startTime;
          if (statusEntry &&
            statusEntry.status.status === 'pending' &&
            totalElapsed > 10000 &&
            !downloadInitiated.get(url)) {
            console.log(`[Download Page] Marking ${url} as error - download never started after ${totalElapsed}ms`);
            statusEntry.status.status = 'error';
            statusEntry.status.error = 'Download never started - timeout';
            statusEntry.status.downloaded = false;
          }
        });
        renderPDFList();
      }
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
      // Close and remove tabs from tracking even on error/stuck
      urls.forEach(() => closeAndRemoveFirstTab());
      const reason = hasError ? 'error' : (hasStuckDownload ? 'stuck download' : 'download never started');
      console.log(`[Download Page] Exiting wait due to ${reason}`);
      return;
    }

    if (allComplete) {
      // Close and remove completed tabs before proceeding to next batch
      urls.forEach(() => closeAndRemoveFirstTab());
      console.log(`[Download Page] All downloads complete for batch`);
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  // Timeout reached - do one final status sync so we don't mark as timeout if completion just arrived
  requestStatusUpdate();
  await new Promise(resolve => setTimeout(resolve, 600));
  const allCompleteAfterSync = urls.every(url => {
    const statusEntry = findStatusByUrl(url);
    return statusEntry && (statusEntry.status.status === 'completed' || statusEntry.status.downloaded === true);
  });
  if (allCompleteAfterSync) {
    urls.forEach(() => closeAndRemoveFirstTab());
    return;
  }

  // Mark incomplete downloads as errors and release/close tabs so next batch can proceed
  console.log(`[Download Page] Timeout reached after ${timeout}ms`);
  urls.forEach(() => closeAndRemoveFirstTab());
  urls.forEach(url => {
    const statusEntry = findStatusByUrl(url);
    if (statusEntry && !statusEntry.status.downloaded && statusEntry.status.status !== 'error' && statusEntry.status.status !== 'completed') {
      const wasInitiated = downloadInitiated.get(url);
      const errorMsg = wasInitiated ? 'Download timeout' : 'Download never started - timeout';
      console.log(`[Download Page] Marking ${url} as timeout (status: ${statusEntry.status.status}, initiated: ${wasInitiated})`);
      statusEntry.status.status = 'error';
      statusEntry.status.error = errorMsg;
      statusEntry.status.downloaded = false;
    } else if (!statusEntry) {
      // No status entry found - this might be a URL matching issue
      console.warn(`[Download Page] No status entry found for ${url} - possible URL mismatch`);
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
  const reutersCodeFilter = (document.getElementById('reutersCodeFilter') && document.getElementById('reutersCodeFilter').value.trim()) || '';
  const sequenceIdStartFilter = (document.getElementById('sequenceIdStartFilter') && document.getElementById('sequenceIdStartFilter').value.trim()) || '';
  const sequenceIdEndFilter = (document.getElementById('sequenceIdEndFilter') && document.getElementById('sequenceIdEndFilter').value.trim()) || '';
  const identifierFilter = (document.getElementById('identifierFilter') && document.getElementById('identifierFilter').value.trim()) || '';

  // Store current filters
  currentFilters.newsType = newsTypeFilter;
  currentFilters.status = statusFilter;
  currentFilters.reutersCode = reutersCodeFilter;
  currentFilters.sequenceIdStart = sequenceIdStartFilter;
  currentFilters.sequenceIdEnd = sequenceIdEndFilter;
  currentFilters.identifier = identifierFilter;

  // Fetch new data from API with filter parameters (reset to page 1)
  processState.currentPage = 1;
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
  const pageInfo = processState.currentPage >= 1 ? ` (Page ${processState.currentPage})` : '';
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

