// Background service worker for handling uploads and tab management

// Import service account auth (will be available via importScripts in service worker)
importScripts('service-account-auth.js');

// URL to record ID mapping (from API)
const urlToRecordId = new Map(); // url -> recordId (from API)

// Download tracking: downloadId -> { url, filename, originalUrl }
const downloadTracking = new Map(); // downloadId -> { url, filename, originalUrl, dataUrl }
// URL mapping: final URL (from content script) -> original URL (from page list)
const urlMapping = new Map(); // finalUrl -> originalUrl

// Completed downloads tracking: url -> { status: 'completed', progress: 100 }
const completedDownloads = new Map(); // url -> { status, progress, error }

// PDF data URLs storage: url -> dataUrl (for uploads without re-fetching)
const pdfDataUrls = new Map(); // url -> dataUrl

// Normalize URL for matching (removes protocol, .pdf extension; case-insensitive for .PDF vs .pdf and host)
function normalizeUrlForMatching(url) {
  if (!url) return url;
  try {
    // Remove http:// or https:// prefix for matching
    let normalized = url.replace(/^https?:\/\//i, '');
    // Remove trailing .pdf or .PDF extension for matching
    normalized = normalized.replace(/\.pdf$/i, '');
    // Decode to handle encoding differences (e.g. %20 vs space)
    normalized = decodeURIComponent(normalized);
    // Lowercase so .PDF vs .pdf and host casing (e.g. EGX vs egx) never break matching
    return normalized.toLowerCase();
  } catch (e) {
    let normalized = url.replace(/^https?:\/\//i, '').replace(/\.pdf$/i, '');
    return normalized.toLowerCase();
  }
}

// Find completed download by URL (handles http/https mismatch)
function findCompletedDownload(url) {
  if (!url) return null;
  const normalized = normalizeUrlForMatching(url);
  // Try exact match first
  if (completedDownloads.has(url)) {
    return { key: url, value: completedDownloads.get(url) };
  }
  // Try normalized match
  for (const [key, value] of completedDownloads.entries()) {
    if (normalizeUrlForMatching(key) === normalized) {
      return { key: key, value: value };
    }
  }
  return null;
}

// Find data URL by URL (handles http/https mismatch)
function findDataUrlByUrl(url) {
  if (!url) return null;
  const normalized = normalizeUrlForMatching(url);
  // Try exact match first
  if (pdfDataUrls.has(url)) {
    return { key: url, value: pdfDataUrls.get(url) };
  }
  // Try normalized match
  for (const [key, value] of pdfDataUrls.entries()) {
    if (normalizeUrlForMatching(key) === normalized) {
      return { key: key, value: value };
    }
  }
  return null;
}

// Find record ID by URL (handles http/https mismatch)
function findRecordIdByUrl(url) {
  if (!url) return null;
  const normalized = normalizeUrlForMatching(url);
  // Try exact match first
  if (urlToRecordId.has(url)) {
    return urlToRecordId.get(url);
  }
  // Try normalized match
  for (const [key, value] of urlToRecordId.entries()) {
    if (normalizeUrlForMatching(key) === normalized) {
      return value;
    }
  }
  return null;
}

// Load config helper
async function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['egxConfig'], (result) => {
      const defaultConfig = {
        apiBaseUrl: 'http://localhost:8001',
        apiKey: '',
        driveFolderId: '0AG_fnFFmchhYUk9PVA', // Shared Drive folder ID
        driveFolderName: 'EGX PDFs',
        autoUpload: true,
        downloadDelay: 3000,
        uploadRetryAttempts: 3,
        uploadRetryDelay: 5000,
        fetchStatus: 'pending'
      };
      resolve(result.egxConfig || defaultConfig);
    });
  });
}

// Fetch URLs from API endpoint (GET /egx-pdfs)
// Supports: start_sequence_id, end_sequence_id (range or offset), cursor, page
async function fetchUrlsFromEndpoint(newsSectorId = null, status = null, page = 1, nextCursor = null, reutersCode = null, startSequenceId = null, endSequenceId = null) {
  try {
    const config = await getConfig();
    const baseUrl = config.apiBaseUrl || 'http://localhost:8001';
    const headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    };

    // Always use Basic Auth (username:password format)
    if (config.apiKey) {
      // Base64 encode username:password for Basic auth
      const credentials = btoa(config.apiKey);
      headers['Authorization'] = `Basic ${credentials}`;
      console.log('[Background] Using Basic Auth');
    }

    // Build query parameters
    const params = new URLSearchParams();
    if (status) {
      params.append('status', status);
    } else if (config.fetchStatus) {
      params.append('status', config.fetchStatus);
    }
    if (newsSectorId) {
      params.append('news_sector_id', newsSectorId);
    }
    if (reutersCode) {
      params.append('reuters_code', reutersCode);
    }
    const startSeq = startSequenceId != null && startSequenceId !== '' ? parseInt(String(startSequenceId).trim(), 10) : null;
    const endSeq = endSequenceId != null && endSequenceId !== '' ? parseInt(String(endSequenceId).trim(), 10) : null;
    if (startSeq != null && !Number.isNaN(startSeq)) {
      params.append('start_sequence_id', String(startSeq));
      if (endSeq != null && !Number.isNaN(endSeq)) {
        params.append('end_sequence_id', String(endSeq));
      }
    }
    if (nextCursor != null && nextCursor !== '' && (startSeq == null || Number.isNaN(startSeq))) {
      params.append('cursor', nextCursor);
    } else if (startSeq == null || Number.isNaN(startSeq)) {
      params.append('page', String(page));
    }
    params.append('page_size', '100'); // Max allowed

    const url = `${baseUrl}/egx-pdfs?${params.toString()}`;
    console.log('[Background] Fetching URLs from:', url);

    const response = await fetch(url, {
      method: 'GET',
      headers: headers
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`HTTP ${response.status}: ${errorText}`);
    }

    const data = await response.json();

    // API returns: { items: [{ id, pdf_url, status, ... }], total, page, page_size, total_pages }
    if (!data.items || !Array.isArray(data.items)) {
      throw new Error('Invalid response format: expected object with items array');
    }

    // Extract URLs and record IDs with additional metadata
    const urlsWithIds = data.items.map(item => ({
      url: item.pdf_url,
      recordId: item.id,
      status: item.status,
      newsSectorId: item.news_sector_id,
      apiStatus: item.status,
      scrappedPdfFileUrl: item.scrapped_pdf_file_url,
      reutersCode: item.reuters_code || null,
      reviewedByHumanAt: item.reviewed_by_human_at || null
    }));

    // Store URL to record ID mapping
    urlsWithIds.forEach(({ url, recordId }) => {
      urlToRecordId.set(url, recordId);
    });

    const urls = urlsWithIds.map(item => item.url);

    // Support both offset (total_pages, total) and cursor (has_more) APIs — infinite pagination
    const hasMore = !!data.has_more;
    const pageSize = data.page_size || 100;
    const currentPage = data.page != null ? data.page : page;
    let totalPages;
    if (data.total != null && data.total >= 0 && pageSize > 0) {
      totalPages = Math.max(1, Math.ceil(data.total / pageSize));
    } else if (data.total_pages != null && data.total_pages >= 1) {
      totalPages = data.total_pages;
    } else if (hasMore || data.next_cursor) {
      totalPages = Math.max(currentPage + 1, 2);
    } else {
      totalPages = Math.max(1, currentPage);
    }
    // If API says there is more data, ensure we don't cap page count
    if (hasMore || data.next_cursor) {
      totalPages = Math.max(totalPages, currentPage + 1);
    }

    console.log(`[Background] Fetched ${urls.length} URLs (total: ${data.total}, page: ${currentPage}/${totalPages}, has_more: ${hasMore})`);
    return {
      success: true,
      urls: urls,
      count: urls.length,
      total: data.total,
      page: currentPage,
      totalPages,
      hasMore,
      nextCursor: data.next_cursor || null,
      urlsWithIds: urlsWithIds // Include full metadata for frontend
    };
  } catch (error) {
    console.error('[Background] Endpoint fetch error:', error);
    return { success: false, error: error.message };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'openTab') {
    // Open tab in background
    chrome.tabs.create({
      url: message.url,
      active: false
    }, (tab) => {
      if (chrome.runtime.lastError) {
        console.error('[Background] Failed to create tab:', chrome.runtime.lastError);
        sendResponse({ error: chrome.runtime.lastError.message });
      } else if (tab) {
        sendResponse(tab);
      } else {
        console.error('[Background] Tab creation failed: tab is undefined');
        sendResponse({ error: 'Failed to create tab: tab is undefined' });
      }
    });
    return true;
  }

  if (message.type === 'updateApiRecord') {
    getConfig().then(config => {
      updateApiRecord(message.recordId, message.data, config)
        .then(result => sendResponse({ success: true, data: result }))
        .catch(error => sendResponse({ success: false, error: error.message }));
    });
    return true;
  }

  if (message.type === 'fetchUrlsFromEndpoint') {
    // Fetch URLs from configured endpoint (supports cursor, start_sequence_id, end_sequence_id, reuters_code)
    fetchUrlsFromEndpoint(
      message.newsSectorId,
      message.status,
      message.page || 1,
      message.nextCursor || null,
      message.reutersCode || null,
      message.startSequenceId ?? null,
      message.endSequenceId ?? null
    ).then(result => {
      sendResponse(result);
    });
    return true;
  }

  if (message.type === 'fetchPdfByIdentifier') {
    // Fetch single EGX PDF by identifier (GET /egx-pdfs/identifier/{identifier})
    (async () => {
      try {
        const identifier = (message.identifier || '').trim();
        if (!identifier) {
          sendResponse({ success: false, error: 'Identifier is required' });
          return;
        }
        const config = await getConfig();
        const baseUrl = config.apiBaseUrl || 'http://localhost:8001';
        const headers = {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        };
        if (config.apiKey) {
          const credentials = btoa(config.apiKey);
          headers['Authorization'] = `Basic ${credentials}`;
        }
        const url = `${baseUrl}/egx-pdfs/identifier/${encodeURIComponent(identifier)}`;
        console.log('[Background] Fetching PDF by identifier:', url);
        const response = await fetch(url, { method: 'GET', headers });
        if (!response.ok) {
          const errorText = await response.text();
          if (response.status === 404) {
            sendResponse({ success: false, error: 'Not found', items: [] });
            return;
          }
          throw new Error(`HTTP ${response.status}: ${errorText}`);
        }
        const item = await response.json();
        const urlsWithIds = [{
          url: item.pdf_url,
          recordId: item.id,
          status: item.status,
          newsSectorId: item.news_sector_id,
          apiStatus: item.status,
          scrappedPdfFileUrl: item.scrapped_pdf_file_url,
          reutersCode: item.reuters_code || null,
          reviewedByHumanAt: item.reviewed_by_human_at || null
        }];
        sendResponse({
          success: true,
          urls: urlsWithIds.map(i => i.url),
          count: 1,
          total: 1,
          page: 1,
          totalPages: 1,
          hasMore: false,
          nextCursor: null,
          urlsWithIds
        });
      } catch (error) {
        console.error('[Background] fetchPdfByIdentifier error:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  if (message.type === 'fetchNewsTypes') {
    // Fetch news types from API
    (async () => {
      try {
        const config = await getConfig();
        const baseUrl = config.apiBaseUrl || 'http://localhost:8001';
        const headers = {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        };

        // Always use Basic Auth
        if (config.apiKey) {
          const credentials = btoa(config.apiKey);
          headers['Authorization'] = `Basic ${credentials}`;
        }

        const url = `${baseUrl}/egx-news-types`;
        console.log('[Background] Fetching news types from:', url);
        const response = await fetch(url, {
          method: 'GET',
          headers: headers
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const data = await response.json();
        console.log('[Background] Fetched news types:', data);
        sendResponse({ success: true, newsTypes: data });
      } catch (error) {
        console.error('[Background] Fetch news types error:', error);
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true; // Indicate we will send response asynchronously
  }

  if (message.type === 'testEndpoint') {
    // Test API endpoint connection (GET /egx-pdfs)
    (async () => {
      try {
        const baseUrl = message.apiBaseUrl || 'http://localhost:8001';
        const headers = {
          'Accept': 'application/json',
          'Content-Type': 'application/json'
        };

        // Always use Basic Auth (username:password format)
        if (message.apiKey) {
          // Base64 encode username:password for Basic auth
          const credentials = btoa(message.apiKey);
          headers['Authorization'] = `Basic ${credentials}`;
          console.log('[Background] Using Basic Auth');
        }

        const params = new URLSearchParams();
        params.append('page', '1');
        params.append('page_size', '10'); // Just test with 10 items

        const url = `${baseUrl}/egx-pdfs?${params.toString()}`;
        console.log('[Background] Testing API connection to:', url);
        console.log('[Background] Auth type: Basic Auth');

        const response = await fetch(url, {
          method: 'GET',
          headers: headers,
          mode: 'cors' // Explicitly set CORS mode
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error('[Background] API test failed:', response.status, errorText);
          throw new Error(`HTTP ${response.status}: ${errorText}`);
        }

        const data = await response.json();

        // API returns: { items: [...], total, page, page_size, total_pages }
        if (!data.items || !Array.isArray(data.items)) {
          throw new Error('Invalid response format: expected object with items array');
        }

        sendResponse({
          success: true,
          count: data.items.length,
          total: data.total,
          message: `API connected! Found ${data.items.length} items (total: ${data.total})`
        });
      } catch (error) {
        console.error('[Background] Test endpoint error:', error);
        let errorMessage = error.message;

        // Provide more helpful error messages
        if (errorMessage.includes('Failed to fetch') || errorMessage.includes('NetworkError')) {
          errorMessage = `Network error: Cannot connect to ${baseUrl}. Check if the API server is running and the URL is correct.`;
        } else if (errorMessage.includes('CORS')) {
          errorMessage = `CORS error: The API server needs to allow requests from Chrome extensions.`;
        }

        sendResponse({
          success: false,
          error: errorMessage
        });
      }
    })();
    return true;
  }

  if (message.type === 'openAllTabs') {
    // Open all PDF URLs in tabs
    const urls = message.urls || [];

    // Get config asynchronously
    getConfig().then(config => {
      const delay = config.downloadDelay || 3000;

      urls.forEach((url, index) => {
        setTimeout(() => {
          chrome.tabs.create({
            url: url,
            active: false
          });
        }, index * delay);
      });
    });

    sendResponse({ success: true, count: urls.length });
    return true;
  }

  if (message.type === 'openBatchTabs') {
    // Open PDF URLs in tabs (for batch processing)
    const urls = message.urls || [];

    getConfig().then(config => {
      const delay = config.downloadDelay || 3000;

      urls.forEach((url, index) => {
        setTimeout(() => {
          chrome.tabs.create({
            url: url,
            active: false
          });
        }, index * delay);
      });
    });

    sendResponse({ success: true, count: urls.length });
    return true;
  }

  if (message.type === 'openSingleTab') {
    // Open a single PDF URL in a tab (for sequential processing with rate limiting)
    const url = message.url;
    const originalUrl = message.originalUrl || url; // Original URL from page list (may have .PDF vs .pdf)

    if (!url) {
      sendResponse({ success: false, error: 'No URL provided' });
      return true;
    }

    chrome.tabs.create({
      url: url,
      active: false
    }, (tab) => {
      if (chrome.runtime.lastError) {
        console.error('[Background] Failed to create tab:', chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else if (tab && tab.id) {
        // Always store mapping: tabId -> originalUrl (so we can use original URL for status updates)
        // This is critical because the browser may convert .PDF to .pdf when loading the page
        // Even if originalUrl === url now, the tab's actual URL might change after navigation
        urlMapping.set(tab.id, originalUrl);
        sendResponse({ success: true, tabId: tab.id });
      } else {
        console.error('[Background] Tab creation failed: tab is undefined');
        sendResponse({ success: false, error: 'Failed to create tab: tab is undefined' });
      }
    });

    return true;
  }

  if (message.type === 'getDriveToken') {
    // Get Drive access token for content scripts
    getDriveToken().then(result => {
      sendResponse(result);
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  if (message.type === 'uploadPDF') {
    // Upload a PDF to GCS
    handleUpload(message.url, message.filename).then(result => {
      sendResponse(result);
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  if (message.type === 'uploadAllPDFs') {
    // Upload multiple PDFs
    const urls = message.urls || [];
    Promise.all(urls.map(url => {
      // Extract filename from URL for upload
      const filename = getFileNameFromUrlForDrive(url);
      return handleUpload(url, filename).then(result => {
        // Send status update for each upload
        sendUploadStatusUpdate(url, result.success ? 'uploaded' : 'error', result.success ? 100 : 0, result.error, result.webViewLink);
        return { url, ...result };
      });
    })).then(results => {
      sendResponse({ success: true, results: results });
    });
    return true;
  }

  if (message.type === 'saveServiceAccount') {
    // Save service account key
    serviceAccountAuth.saveServiceAccountKey(message.jsonKey).then(() => {
      sendResponse({ success: true });
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  if (message.type === 'testServiceAccount') {
    // Test service account connection
    serviceAccountAuth.getAccessToken().then(result => {
      sendResponse(result);
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  if (message.type === 'testDriveFolder') {
    // Test Drive folder access
    (async () => {
      try {
        const folderIdInput = message.folderId || '';
        console.log('[Background] Test folder - Input:', folderIdInput);
        const folderId = extractFolderId(folderIdInput);
        console.log('[Background] Test folder - Extracted ID:', folderId);

        if (!folderId) {
          sendResponse({
            success: false,
            error: 'Folder ID is required'
          });
          return;
        }

        // Force token refresh to ensure we have the correct scope
        const tokenResult = await serviceAccountAuth.getAccessToken(true);
        if (!tokenResult.success) {
          console.error('[Background] Token generation failed:', tokenResult.error);
          sendResponse({
            success: false,
            error: `Authentication failed: ${tokenResult.error}`
          });
          return;
        }
        console.log('[Background] Token obtained, length:', tokenResult.token.length);

        // Check folder access (add supportsAllDrives=true for Shared Drive support)
        const apiUrl = `https://www.googleapis.com/drive/v3/files/${folderId}?fields=id,name,capabilities,permissions,driveId&supportsAllDrives=true`;
        console.log('[Background] Test folder - API URL:', apiUrl);

        const folderResponse = await fetch(apiUrl, {
          headers: {
            'Authorization': `Bearer ${tokenResult.token}`
          }
        });

        console.log('[Background] Test folder - Response status:', folderResponse.status);

        if (!folderResponse.ok) {
          const errorText = await folderResponse.text();
          console.log('[Background] Test folder - Error response:', errorText);
          let errorData = {};
          try {
            errorData = JSON.parse(errorText);
          } catch (e) {
            // Not JSON
          }

          if (folderResponse.status === 404) {
            sendResponse({
              success: false,
              error: `Folder not found. Extracted ID: ${folderId}. Please verify the Folder ID is correct and the folder is in a Shared Drive.`
            });
          } else if (folderResponse.status === 403) {
            sendResponse({
              success: false,
              error: `Access denied. Please add the service account (egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com) as a member of the Shared Drive with "Content Manager" role.`
            });
          } else {
            sendResponse({
              success: false,
              error: `Cannot access folder: HTTP ${folderResponse.status}. ${errorData.error?.message || errorText || 'Unknown error'}`
            });
          }
          return;
        }

        const folderData = await folderResponse.json();
        console.log('[Background] Test folder - Success:', folderData);
        sendResponse({
          success: true,
          message: `✅ Folder accessible: "${folderData.name}" (${folderData.id})`,
          folderName: folderData.name,
          folderId: folderData.id
        });
      } catch (error) {
        console.error('[Background] Test folder - Exception:', error);
        sendResponse({
          success: false,
          error: `Test failed: ${error.message}`
        });
      }
    })();
    return true;
  }

  if (message.type === 'removeServiceAccount') {
    // Remove service account key
    serviceAccountAuth.removeServiceAccountKey().then(() => {
      sendResponse({ success: true });
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  if (message.type === 'downloadPDFToDir') {
    // Download PDF to egx_pdfs subdirectory
    const filename = message.filename;
    const finalUrl = message.url || ''; // Final URL from content script (window.location.href after redirect)

    // Try to find original URL from tab mapping (if tab was opened via openSingleTab)
    // Otherwise, try to find by matching finalUrl against known URLs using normalization
    let originalUrl = finalUrl;
    if (sender && sender.tab && sender.tab.id) {
      const mappedOriginal = urlMapping.get(sender.tab.id);
      if (mappedOriginal) {
        originalUrl = mappedOriginal;
        // Clean up mapping after use
        urlMapping.delete(sender.tab.id);
      } else {
        // Try to find original by matching finalUrl against completedDownloads keys using normalization
        // This handles cases where .PDF was converted to .pdf
        const existing = findCompletedDownload(finalUrl);
        if (existing) {
          originalUrl = existing.key;
        } else {
          // Also try to find in urlToRecordId map (from API) using normalization
          // This ensures we get the original .PDF URL from the API
          const recordId = findRecordIdByUrl(finalUrl);
          if (recordId) {
            // Find the original URL from urlToRecordId map
            for (const [key, value] of urlToRecordId.entries()) {
              if (value === recordId && normalizeUrlForMatching(key) === normalizeUrlForMatching(finalUrl)) {
                originalUrl = key;
                break;
              }
            }
          }
        }
      }
    }

    // Check if we received a data URL (blob) or a regular URL
    if (message.dataUrl) {
      // Validate data URL MIME type - reject HTML
      const dataUrlMime = message.dataUrl.split(',')[0].split(':')[1]?.split(';')[0] || '';

      if (dataUrlMime === 'text/html' || dataUrlMime.includes('text/html')) {
        console.error('[Background] ❌ Rejected HTML data URL:', originalUrl);
        sendResponse({ success: false, error: 'HTML content detected instead of PDF' });
        return true;
      }

      // Use data URL from content script (preserves session/cookies)
      chrome.downloads.download({
        url: message.dataUrl,
        filename: `egx_pdfs/${filename}`,
        saveAs: false,
        conflictAction: 'uniquify'
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('[Background] Download failed:', chrome.runtime.lastError);
          sendResponse({ success: false, error: chrome.runtime.lastError.message });
        } else {
          console.log(`[Background] ✅ Download started: egx_pdfs/${filename} (ID: ${downloadId})`);
          // Track this download
          if (originalUrl) {
            // Clear any previous completed status for this URL (in case of re-download) - handle protocol mismatch
            const existing = findCompletedDownload(originalUrl);
            if (existing) {
              completedDownloads.delete(existing.key);
            } else {
              completedDownloads.delete(originalUrl);
            }
            downloadTracking.set(downloadId, { url: originalUrl, filename: filename, dataUrl: message.dataUrl });
            // Send initial status update
            sendDownloadStatusUpdate(originalUrl, 'downloading', 0);
          }
          sendResponse({ success: true, downloadId: downloadId });
        }
      });
    } else if (message.url) {
      // Fallback: try direct URL download
      chrome.downloads.download({
        url: message.url,
        filename: `egx_pdfs/${filename}`,
        saveAs: false,
        conflictAction: 'uniquify'
      }, (downloadId) => {
        if (chrome.runtime.lastError) {
          console.error('[Background] Download failed:', chrome.runtime.lastError);
          sendResponse({ success: false, error: chrome.runtime.lastError.message });
        } else {
          console.log(`[Background] ✅ Download started: egx_pdfs/${filename} (ID: ${downloadId})`);
          // Track this download
          // Clear any previous completed status for this URL (in case of re-download) - handle protocol mismatch
          const existing = findCompletedDownload(message.url);
          if (existing) {
            completedDownloads.delete(existing.key);
          } else {
            completedDownloads.delete(message.url);
          }
          downloadTracking.set(downloadId, { url: message.url, filename: filename, dataUrl: null });
          // Send initial status update
          sendDownloadStatusUpdate(message.url, 'downloading', 0);
          sendResponse({ success: true, downloadId: downloadId });
        }
      });
    } else {
      sendResponse({ success: false, error: 'No URL or data provided' });
    }
    return true;
  }

  if (message.type === 'getStatus') {
    // Return current download status for all tracked downloads
    // Check active downloads and send their status
    downloadTracking.forEach((info, downloadId) => {
      // Query download state
      chrome.downloads.search({ id: downloadId }, (results) => {
        if (results && results.length > 0) {
          const download = results[0];
          let status = 'downloading';
          let progress = 0;
          let error = null;

          if (download.state === 'complete') {
            status = 'completed';
            progress = 100;
            // Store in completed downloads
            completedDownloads.set(info.url, { status, progress, error });
          } else if (download.state === 'interrupted') {
            status = 'error';
            progress = 0;
            error = download.error ? download.error.current : 'Download interrupted';
            // Store in completed downloads
            completedDownloads.set(info.url, { status, progress, error });
          } else if (download.totalBytes > 0) {
            progress = Math.round((download.bytesReceived / download.totalBytes) * 100);
          }

          sendDownloadStatusUpdate(info.url, status, progress, error);
        }
      });
    });

    // Also send status for completed downloads (in case page missed the initial update)
    completedDownloads.forEach((statusInfo, url) => {
      sendDownloadStatusUpdate(url, statusInfo.status, statusInfo.progress, statusInfo.error);
    });

    sendResponse({ success: true });
    return true;
  }
});

// Drive Upload handler
async function handleUpload(url, filename) {
  try {
    const config = await getConfig();

    // Try to get stored data URL (handles http/https mismatch)
    let storedDataUrl = null;
    const dataUrlEntry = findDataUrlByUrl(url);
    if (dataUrlEntry) {
      storedDataUrl = dataUrlEntry.value;
    }

    // Upload to Google Drive (pass data URL if available)
    const uploadResult = await uploadToDrive(url, filename, config, storedDataUrl);

    // If upload successful, update API record
    if (uploadResult.success && uploadResult.webViewLink) {
      const recordId = findRecordIdByUrl(url);
      if (recordId) {
        try {
          await updateApiRecord(recordId, {
            status: 'completed',
            scrapped_pdf_file_url: uploadResult.webViewLink
          }, config);
          console.log(`[Background] ✅ API record ${recordId} updated with Drive URL`);
        } catch (apiError) {
          console.error(`[Background] Failed to update API record:`, apiError);
          // Don't fail the upload if API update fails
        }
      } else {
        console.warn(`[Background] No record ID found for URL: ${url}`);
      }
    }

    return uploadResult;
  } catch (error) {
    console.error('[Background] Upload error:', error);
    return { success: false, error: error.message };
  }
}

// Update API record (PUT /egx-pdfs/{record_id})
async function updateApiRecord(recordId, data, config) {
  const baseUrl = config.apiBaseUrl || 'http://localhost:8001';
  const headers = {
    'Accept': 'application/json',
    'Content-Type': 'application/json'
  };

  // Always use Basic Auth (username:password format)
  if (config.apiKey) {
    // Base64 encode username:password for Basic auth
    const credentials = btoa(config.apiKey);
    headers['Authorization'] = `Basic ${credentials}`;
    console.log('[Background] Using Basic Auth for API update');
  }

  const url = `${baseUrl}/egx-pdfs/${recordId}`;
  console.log(`[Background] Updating API record ${recordId}:`, data);

  const response = await fetch(url, {
    method: 'PUT',
    headers: headers,
    body: JSON.stringify(data)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`HTTP ${response.status}: ${errorText}`);
  }

  return await response.json();
}

// Service account authentication is handled by service-account-auth.js

// Upload to Google Drive (inline implementation)
// Extract folder ID from URL or return as-is if already an ID
function extractFolderId(folderIdOrUrl) {
  if (!folderIdOrUrl) return '';

  // If it's already just an ID (no slashes or special chars), return as-is
  if (!folderIdOrUrl.includes('/') && !folderIdOrUrl.includes('?')) {
    return folderIdOrUrl.trim();
  }

  // Try to extract from URL
  // Pattern: https://drive.google.com/drive/folders/FOLDER_ID
  const match = folderIdOrUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return match[1];
  }

  // If no match, try to extract any alphanumeric string that looks like an ID
  // Google Drive folder IDs are typically 33 characters, alphanumeric with dashes/underscores
  const idMatch = folderIdOrUrl.match(/([a-zA-Z0-9_-]{25,})/);
  if (idMatch && idMatch[1]) {
    return idMatch[1];
  }

  // Return as-is if we can't extract
  return folderIdOrUrl.trim();
}

// Convert data URL to Blob
function dataURLtoBlob(dataURL) {
  const arr = dataURL.split(',');
  const mimeMatch = arr[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  const blob = new Blob([u8arr], { type: mime });

  // Validate blob - check if it's HTML by examining first bytes
  if (mime === 'text/html' || mime.includes('text/html')) {
    throw new Error('HTML content detected in data URL');
  }

  // Check first few bytes for HTML signature (<html, <!DOCTYPE, etc.)
  if (u8arr.length > 0) {
    const firstBytes = String.fromCharCode.apply(null, Array.from(u8arr.slice(0, Math.min(100, u8arr.length))));
    if (firstBytes.trim().toLowerCase().startsWith('<!doctype') ||
      firstBytes.trim().toLowerCase().startsWith('<html') ||
      firstBytes.includes('<!DOCTYPE') ||
      firstBytes.includes('<html')) {
      throw new Error('HTML content detected in blob (by content signature)');
    }
  }

  return blob;
}

async function uploadToDrive(sourceUrl, filename, config, dataUrl = null) {
  const retryAttempts = config.uploadRetryAttempts || 3;
  const retryDelay = config.uploadRetryDelay || 5000;
  const folderIdInput = config.driveFolderId || '';
  const folderName = config.driveFolderName || 'EGX PDFs';

  // Extract folder ID from URL if full URL was provided
  const folderId = extractFolderId(folderIdInput);

  // Get OAuth token
  const tokenResult = await getDriveToken();
  if (!tokenResult.success) {
    return { success: false, error: `Authentication failed: ${tokenResult.error}` };
  }

  // Service accounts cannot create folders or upload to root
  // User must provide a folder ID that has been shared with the service account
  if (!folderId) {
    return {
      success: false,
      error: 'Drive Folder ID is required. Service accounts cannot create folders. Please share a folder with your service account email and enter its Folder ID in the settings.'
    };
  }

  const targetFolderId = folderId;

  // Verify folder access before attempting upload
  console.log(`[Background] Verifying access to folder: ${targetFolderId}`);
  try {
    const folderCheckResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files/${targetFolderId}?fields=id,name,capabilities,driveId&supportsAllDrives=true`,
      {
        headers: {
          'Authorization': `Bearer ${tokenResult.token}`
        }
      }
    );

    if (!folderCheckResponse.ok) {
      const errorData = await folderCheckResponse.json().catch(() => ({}));
      if (folderCheckResponse.status === 404) {
        return {
          success: false,
          error: `Folder not found. Please verify the Folder ID is correct and the folder is shared with the service account: egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com`
        };
      } else if (folderCheckResponse.status === 403) {
        return {
          success: false,
          error: `Access denied to folder. Please make sure the folder is shared with the service account email (egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com) with "Editor" or "Writer" permissions.`
        };
      } else {
        return {
          success: false,
          error: `Cannot access folder: HTTP ${folderCheckResponse.status}. ${errorData.error?.message || 'Unknown error'}`
        };
      }
    }

    const folderData = await folderCheckResponse.json();
    console.log(`[Background] ✅ Folder accessible: ${folderData.name} (${folderData.id})`);
  } catch (error) {
    console.error(`[Background] Error verifying folder access:`, error);
    // Continue with upload attempt - might still work
  }

  let attempt = 0;

  while (attempt < retryAttempts) {
    try {
      // Use stored data URL if available (bypasses bot protection), otherwise fetch from URL
      let blob;
      if (dataUrl) {
        // Use stored data URL (bypasses bot protection)
        blob = dataURLtoBlob(dataUrl);
      } else {
        // Fallback: fetch from URL (for cases where data URL wasn't stored)
        const fileResponse = await fetch(sourceUrl);
        if (!fileResponse.ok) {
          throw new Error(`Failed to fetch file: HTTP ${fileResponse.status}`);
        }
        blob = await fileResponse.blob();
      }
      const contentType = blob.type || 'application/pdf';

      // Validate blob type - reject HTML or non-PDF content before upload
      const isPDF = blob.type === 'application/pdf' || contentType === 'application/pdf';
      const isHTML = blob.type === 'text/html' || contentType === 'text/html';

      // Additional check: read first bytes to detect HTML by content (if type is empty or suspicious)
      let isHtmlByContent = false;
      if ((!blob.type || blob.type === '' || !isPDF) && blob.size > 0) {
        try {
          const firstBytes = await blob.slice(0, Math.min(100, blob.size)).text();
          const lowerFirstBytes = firstBytes.trim().toLowerCase();
          isHtmlByContent = lowerFirstBytes.startsWith('<!doctype') ||
            lowerFirstBytes.startsWith('<html') ||
            firstBytes.includes('<!DOCTYPE') ||
            firstBytes.includes('<html');
        } catch (e) {
          // If we can't read, continue with type-based validation
        }
      }

      if (isHTML || isHtmlByContent) {
        throw new Error(`HTML content detected instead of PDF (type: ${blob.type}${isHtmlByContent ? ', content signature detected' : ''}). Upload rejected.`);
      }

      if (!isPDF && blob.size < 1000) {
        throw new Error(`Suspiciously small file (${blob.size} bytes) with type ${blob.type}. Upload rejected.`);
      }

      // CRITICAL: Always extract filename from source URL first (source of truth)
      // This ensures we get the correct original filename from the PDF URL
      let driveFileName = getFileNameFromUrlForDrive(sourceUrl);

      // Only use passed filename as fallback if URL extraction fails
      if (!driveFileName || driveFileName === 'document.pdf' || driveFileName === 'undefined') {
        // Try to extract from passed filename parameter
        if (filename && filename !== 'undefined') {
          // Remove directory path if present (e.g., "egx_pdfs/313171_1.pdf" -> "313171_1.pdf")
          driveFileName = filename;
          if (driveFileName.includes('/')) {
            driveFileName = driveFileName.split('/').pop();
          }
          if (driveFileName.includes('\\')) {
            driveFileName = driveFileName.split('\\').pop();
          }
          driveFileName = driveFileName.replace(/^.*[\\\/]/, '');
        }
      }

      // Final validation and fallback
      if (!driveFileName || driveFileName === 'undefined' || driveFileName.trim() === '') {
        driveFileName = 'document.pdf';
        console.warn(`[Background] ⚠️ Using fallback filename: ${driveFileName} (URL: ${sourceUrl})`);
      }

      // Ensure .pdf extension
      if (!driveFileName.toLowerCase().endsWith('.pdf')) {
        driveFileName += '.pdf';
      }

      console.log(`[Background] ✅ Uploading file: ${driveFileName} (extracted from URL: ${sourceUrl})`);

      // Create file metadata
      const metadata = {
        name: driveFileName
      };

      if (targetFolderId && targetFolderId !== 'root') {
        metadata.parents = [targetFolderId];
        // For Shared Drives, we might need to specify the driveId
        // But parents should be enough if the service account is a member
      }

      // Upload using multipart upload
      // Add supportsAllDrives=true for Shared Drive support
      const formData = new FormData();
      formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
      formData.append('file', blob, driveFileName);

      const uploadResponse = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${tokenResult.token}`
          },
          body: formData
        }
      );

      if (!uploadResponse.ok) {
        const errorText = await uploadResponse.text();
        let errorMessage = `Drive upload failed: HTTP ${uploadResponse.status} - ${errorText}`;

        // Provide helpful error messages for common issues
        if (uploadResponse.status === 403) {
          try {
            const errorData = JSON.parse(errorText);
            if (errorData.error?.message?.includes('storage quota') || errorData.error?.message?.includes('storageQuotaExceeded')) {
              errorMessage = `Service accounts CANNOT upload to personal Google Drive folders.\n\n` +
                `Solutions:\n` +
                `1. Use a Google Workspace Shared Drive (create one and use that folder instead)\n` +
                `2. Switch to OAuth authentication (use a regular user account instead of service account)\n\n` +
                `The folder is correctly shared, but Google blocks service account uploads to personal Drive.\n` +
                `Original error: ${errorData.error.message}`;
            }
          } catch (e) {
            // Keep original error message
          }
        }

        throw new Error(errorMessage);
      }

      const result = await uploadResponse.json();
      console.log(`[Background] ✅ Drive upload successful: ${driveFileName} (ID: ${result.id})`);

      // Construct webViewLink from file ID (Drive API doesn't return it in upload response)
      // Format: https://drive.google.com/file/d/{fileId}/view
      const webViewLink = result.id ? `https://drive.google.com/file/d/${result.id}/view` : null;

      return {
        success: true,
        filename: driveFileName,
        fileId: result.id,
        webViewLink: webViewLink,
        size: blob.size
      };

    } catch (error) {
      attempt++;
      console.error(`[Background] Upload attempt ${attempt} failed:`, error);

      // Check if error is 404, if so, do not retry
      if (error.message.includes('HTTP 404')) {
        console.error(`[Background] URL not found (404), aborting retries for: ${sourceUrl}`);
        return { success: false, error: 'File not found (HTTP 404)', filename: filename };
      }

      if (attempt >= retryAttempts) {
        return { success: false, error: error.message, filename: filename };
      }

      await new Promise(resolve => setTimeout(resolve, retryDelay));
    }
  }
}

// Get or create Drive folder
async function getOrCreateDriveFolder(folderName, token) {
  // Search for existing folder
  const query = `name='${folderName.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false and 'root' in parents`;
  const searchResponse = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}`,
    {
      headers: { 'Authorization': `Bearer ${token}` }
    }
  );

  if (searchResponse.ok) {
    const data = await searchResponse.json();
    if (data.files && data.files.length > 0) {
      console.log(`[Background] Found existing Drive folder: ${folderName}`);
      return data.files[0].id;
    }
  }

  // Create folder if not found
  console.log(`[Background] Creating Drive folder: ${folderName}`);
  const createResponse = await fetch(
    'https://www.googleapis.com/drive/v3/files',
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: ['root']
      })
    }
  );

  if (!createResponse.ok) {
    const errorText = await createResponse.text();
    throw new Error(`Failed to create folder: HTTP ${createResponse.status} - ${errorText}`);
  }

  const folderData = await createResponse.json();
  console.log(`[Background] ✅ Drive folder created: ${folderName} (ID: ${folderData.id})`);
  return folderData.id;
}

// Get Google Drive access token using service account
async function getDriveToken() {
  return await serviceAccountAuth.getAccessToken();
}

// Extract filename from URL for Drive uploads (without directory prefix)
// This is the source of truth for the correct filename
function getFileNameFromUrlForDrive(url) {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    let fileName = pathname.split('/').pop() || 'document.pdf';

    // Clean up filename - decode URL encoding
    fileName = decodeURIComponent(fileName);

    // Remove query parameters if any (e.g., "file.pdf?download=1" -> "file.pdf")
    if (fileName.includes('?')) {
      fileName = fileName.split('?')[0];
    }

    // Remove invalid characters for file systems (but keep original name as much as possible)
    fileName = fileName.replace(/[<>:"/\\|?*]/g, '_');

    // Ensure .pdf extension
    if (!fileName.toLowerCase().endsWith('.pdf')) {
      fileName += '.pdf';
    }

    // Return clean filename without directory prefix
    return fileName;
  } catch (e) {
    console.error(`[Background] Error extracting filename from URL ${url}:`, e);
    return 'document.pdf';
  }
}

// Extract just the filename without directory path (for Drive uploads)
function getDriveFileName(filenameOrPath) {
  if (!filenameOrPath || typeof filenameOrPath !== 'string') {
    return 'document.pdf';
  }

  // Remove directory path if present
  let fileName = filenameOrPath;
  if (fileName.includes('/')) {
    fileName = fileName.split('/').pop();
  }
  // Also handle backslashes (Windows paths)
  if (fileName.includes('\\')) {
    fileName = fileName.split('\\').pop();
  }

  // Remove any remaining path separators
  fileName = fileName.replace(/^.*[\\\/]/, '');

  // Fallback
  if (!fileName || fileName === 'undefined') {
    fileName = 'document.pdf';
  }

  return fileName;
}

// Send download status update to download page
function sendDownloadStatusUpdate(url, status, progress, error = null) {
  console.log(`[Background] Sending download status update: ${url} - ${status} (${progress}%)`);
  // Send message to extension pages (download page will listen)
  // Use try-catch since sendMessage might fail if no listeners
  try {
    const messagePayload = {
      type: 'EGX_EXTENSION_RESPONSE',
      action: 'downloadStatus',
      data: {
        url: url,
        status: status,
        progress: progress,
        error: error
      }
    };
    chrome.runtime.sendMessage(messagePayload, (response) => {
      if (chrome.runtime.lastError) {
        // Ignore errors if no listeners (download page might not be open)
        console.log('[Background] No listeners for status update (download page might not be open)');
      }
    });
  } catch (e) {
    console.error('[Background] Error sending status update:', e);
  }
}

// Send upload status update to download page
function sendUploadStatusUpdate(url, status, progress, error = null, webViewLink = null) {
  console.log(`[Background] Sending upload status update: ${url} - ${status} (${progress}%)`);
  try {
    chrome.runtime.sendMessage({
      type: 'EGX_EXTENSION_RESPONSE',
      action: 'uploadStatus',
      data: {
        url: url,
        status: status,
        progress: progress,
        error: error,
        webViewLink: webViewLink
      }
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.log('[Background] No listeners for upload status update (download page might not be open)');
      }
    });
  } catch (e) {
    console.error('[Background] Error sending upload status update:', e);
  }
}

// Listen to Chrome download events to track completion
chrome.downloads.onChanged.addListener((downloadDelta) => {
  const downloadId = downloadDelta.id;
  const tracking = downloadTracking.get(downloadId);

  if (!tracking) {
    return; // Not one of our tracked downloads
  }

  const url = tracking.url;

  // Check if download completed
  if (downloadDelta.state && downloadDelta.state.current === 'complete') {
    console.log(`[Background] ✅ Download completed: ${tracking.filename} (URL: ${url})`);

    // Validate data URL if available - reject HTML before storing
    if (tracking.dataUrl) {
      // Validate data URL MIME type - reject HTML
      const dataUrlMime = tracking.dataUrl.split(',')[0].split(':')[1]?.split(';')[0] || '';

      if (dataUrlMime === 'text/html' || dataUrlMime.includes('text/html')) {
        console.error(`[Background] ❌ Rejected HTML data URL on completion: ${url}`);
        // Mark as error instead of completed
        const existing = findCompletedDownload(url);
        if (existing) {
          completedDownloads.set(existing.key, { status: 'error', progress: 0, error: 'HTML content detected instead of PDF' });
        } else {
          completedDownloads.set(url, { status: 'error', progress: 0, error: 'HTML content detected instead of PDF' });
        }
        sendDownloadStatusUpdate(url, 'error', 0, 'HTML content detected instead of PDF');
        downloadTracking.delete(downloadId);
        return;
      }

      // Check if there's an existing entry with different protocol
      const existingDataUrl = findDataUrlByUrl(url);
      if (existingDataUrl) {
        // Update existing entry
        pdfDataUrls.set(existingDataUrl.key, tracking.dataUrl);
      } else {
        // Store new entry
        pdfDataUrls.set(url, tracking.dataUrl);
      }
    }

    // Store completed status permanently - check if there's an existing entry with different protocol
    const existing = findCompletedDownload(url);
    if (existing) {
      // Update existing entry
      completedDownloads.set(existing.key, { status: 'completed', progress: 100, error: null });
    } else {
      // Store new entry
      completedDownloads.set(url, { status: 'completed', progress: 100, error: null });
    }
    // Send status update with the original URL from tracking (might be different protocol)
    sendDownloadStatusUpdate(url, 'completed', 100);
    // Clean up active tracking after a delay, but keep in completedDownloads
    setTimeout(() => {
      downloadTracking.delete(downloadId);
    }, 5000);
  }

  // Check if download failed
  if (downloadDelta.state && downloadDelta.state.current === 'interrupted') {
    const error = downloadDelta.error ? downloadDelta.error.current : 'Download interrupted';
    console.error(`[Background] ❌ Download failed: ${tracking.filename} - ${error}`);
    // Store error status - check if there's an existing entry with different protocol
    const existing = findCompletedDownload(url);
    if (existing) {
      // Update existing entry
      completedDownloads.set(existing.key, { status: 'error', progress: 0, error: error });
    } else {
      // Store new entry
      completedDownloads.set(url, { status: 'error', progress: 0, error: error });
    }
    sendDownloadStatusUpdate(url, 'error', 0, error);

    // Update API status to 'failed'
    const recordId = findRecordIdByUrl(url);
    if (recordId) {
      getConfig().then(config => {
        updateApiRecord(recordId, { status: 'failed' }, config).catch(err => {
          console.error(`[Background] Failed to update API status to failed:`, err);
        });
      });
    }

    downloadTracking.delete(downloadId);
  }

  // Update progress if available
  if (downloadDelta.bytesReceived && downloadDelta.totalBytes) {
    const progress = Math.round((downloadDelta.bytesReceived.current / downloadDelta.totalBytes.current) * 100);
    sendDownloadStatusUpdate(url, 'downloading', progress);
  }
});


