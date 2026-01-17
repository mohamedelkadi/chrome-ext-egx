// Background service worker for handling downloads and tab management

// Import service account auth (will be available via importScripts in service worker)
importScripts('service-account-auth.js');

// Download tracking
const downloadTracker = new Map(); // downloadId -> {url, filename, status, progress, recordId}
const urlToDownloadId = new Map(); // url -> downloadId
const urlToRecordId = new Map(); // url -> recordId (from API)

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
async function fetchUrlsFromEndpoint() {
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
    if (config.fetchStatus) {
      params.append('status', config.fetchStatus);
    }
    params.append('page', '1');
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
    
    // Extract URLs and record IDs
    const urlsWithIds = data.items.map(item => ({
      url: item.pdf_url,
      recordId: item.id,
      status: item.status
    }));
    
    // Store URL to record ID mapping
    urlsWithIds.forEach(({ url, recordId }) => {
      urlToRecordId.set(url, recordId);
    });
    
    const urls = urlsWithIds.map(item => item.url);
    
    console.log(`[Background] Fetched ${urls.length} URLs (total: ${data.total})`);
    return { 
      success: true, 
      urls: urls, 
      count: urls.length,
      total: data.total,
      urlsWithIds: urlsWithIds
    };
  } catch (error) {
    console.error('[Background] Endpoint fetch error:', error);
    return { success: false, error: error.message };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'downloadPDF') {
    // Download the PDF using background script (different fingerprint)
    let filename = message.filename || getFileNameFromUrl(message.url);
    
    // Ensure filename includes egx_pdfs directory
    if (!filename.startsWith('egx_pdfs/')) {
      filename = `egx_pdfs/${filename}`;
    }
    
    // Note: chrome.downloads API doesn't support headers option
    // But background script context has different fingerprint
    console.log(`[Background] Starting download: ${filename}`);
    console.log(`[Background] URL: ${message.url}`);
    
    chrome.downloads.download({
      url: message.url,
      saveAs: false,
      filename: filename
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error(`[Background] Download error for ${filename}:`, chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message, url: message.url });
      } else {
        console.log(`[Background] ✅ Download started: ${filename} (ID: ${downloadId})`);
        // Track download
        downloadTracker.set(downloadId, {
          url: message.url,
          filename: filename,
          status: 'downloading',
          progress: 0
        });
        urlToDownloadId.set(message.url, downloadId);
        sendResponse({ success: true, downloadId, filename, url: message.url });
      }
    });
    return true; // Keep channel open for async response
  }
  
  if (message.type === 'downloadPDFs') {
    // Download multiple PDFs with delays
    const urls = message.urls || [];
    console.log(`Starting batch download of ${urls.length} PDFs`);
    
    urls.forEach((url, index) => {
      setTimeout(() => {
        const filename = getFileNameFromUrl(url);
        chrome.downloads.download({
          url: url,
          saveAs: false,
          filename: filename
        }, (downloadId) => {
          if (chrome.runtime.lastError) {
            console.error(`Download failed for ${filename}:`, chrome.runtime.lastError);
          } else {
            console.log(`Download started: ${filename} (ID: ${downloadId})`);
          }
        });
      }, index * 3000 + Math.random() * 2000); // 3-5 seconds between each
    });
    
    sendResponse({ success: true, count: urls.length });
    return true;
  }
  
  if (message.type === 'openTab') {
    // Open tab in background
    chrome.tabs.create({
      url: message.url,
      active: false
    }, (tab) => {
      sendResponse(tab);
    });
    return true;
  }
  
  if (message.type === 'pdfTabOpened') {
    // PDF tab was opened, auto-download it
    console.log(`[Background] PDF tab opened: ${message.filename}`);
    let filename = message.filename || getFileNameFromUrl(message.url);
    
    // Ensure filename includes egx_pdfs directory
    if (!filename.startsWith('egx_pdfs/')) {
      filename = `egx_pdfs/${filename}`;
    }
    
    chrome.downloads.download({
      url: message.url,
      saveAs: false,
      filename: filename
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error(`[Background] Download error: ${chrome.runtime.lastError.message}`);
      } else {
        console.log(`[Background] ✅ Auto-download started: ${filename} (ID: ${downloadId})`);
      }
    });
    
    sendResponse({ success: true });
    return true;
  }
  
  if (message.type === 'downloadAllOpenPDFs') {
    // Download PDFs from all open tabs
    chrome.tabs.query({}, (tabs) => {
      const pdfTabs = tabs.filter(tab => 
        tab.url && tab.url.includes('egx.com.eg') && tab.url.includes('.pdf')
      );
      
      console.log(`[Background] Found ${pdfTabs.length} PDF tabs`);
      
      pdfTabs.forEach((tab, index) => {
        setTimeout(() => {
          const filename = getFileNameFromUrl(tab.url);
          chrome.downloads.download({
            url: tab.url,
            saveAs: false,
            filename: filename
          }, (downloadId) => {
            if (chrome.runtime.lastError) {
              console.error(`[Background] Failed: ${filename} - ${chrome.runtime.lastError.message}`);
            } else {
              console.log(`[Background] ✅ Downloading: ${filename} (ID: ${downloadId})`);
              // Track download
              downloadTracker.set(downloadId, {
                url: tab.url,
                filename: filename,
                status: 'downloading',
                progress: 0
              });
              urlToDownloadId.set(tab.url, downloadId);
            }
          });
        }, index * 1000); // 1 second between each
      });
      
      sendResponse({ success: true, count: pdfTabs.length });
    });
    return true;
  }
  
  if (message.type === 'fetchUrlsFromEndpoint') {
    // Fetch URLs from configured endpoint
    fetchUrlsFromEndpoint().then(result => {
      sendResponse(result);
    });
    return true;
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
  
  if (message.type === 'getStatus') {
    // Get download/upload status for all tracked PDFs
    const status = {};
    downloadTracker.forEach((info, downloadId) => {
      status[info.url] = {
        status: info.status,
        downloaded: info.status === 'completed',
        uploaded: info.uploaded || false,
        progress: info.progress || 0,
        error: info.error || null
      };
    });
    
    sendResponse({ success: true, status: status });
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
      const tracked = Array.from(downloadTracker.values()).find(t => t.url === url);
      if (tracked) {
        return handleUpload(url, tracked.filename);
      }
      return Promise.resolve({ success: false, error: 'PDF not found' });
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
});

// Drive Upload handler
async function handleUpload(url, filename) {
  try {
    const config = await getConfig();
    
    // Upload to Google Drive
    const uploadResult = await uploadToDrive(url, filename, config);
    
    // Update tracked download
    const downloadId = urlToDownloadId.get(url);
    if (downloadId) {
      const tracked = downloadTracker.get(downloadId);
      if (tracked) {
        tracked.uploaded = uploadResult.success;
        tracked.uploadStatus = uploadResult.success ? 'uploaded' : 'error';
        tracked.uploadError = uploadResult.error || null;
      }
    }
    
    // If upload successful, update API record
    if (uploadResult.success && uploadResult.webViewLink) {
      const recordId = urlToRecordId.get(url);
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
    
    // Notify download page
    notifyDownloadPage(url, {
      status: uploadResult.success ? 'uploaded' : 'error',
      uploaded: uploadResult.success,
      error: uploadResult.error || null
    });
    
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

async function uploadToDrive(sourceUrl, filename, config) {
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
      // Fetch file from source URL
      const fileResponse = await fetch(sourceUrl);
      if (!fileResponse.ok) {
        throw new Error(`Failed to fetch file: HTTP ${fileResponse.status}`);
      }
      
      const blob = await fileResponse.blob();
      const contentType = blob.type || 'application/pdf';
      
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
      return {
        success: true,
        filename: driveFileName,
        fileId: result.id,
        webViewLink: result.webViewLink,
        size: blob.size
      };
      
    } catch (error) {
      attempt++;
      console.error(`[Background] Upload attempt ${attempt} failed:`, error);
      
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

function getFileNameFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    let fileName = pathname.split('/').pop() || 'document.pdf';
    
    // Clean up filename
    fileName = decodeURIComponent(fileName);
    
    // Ensure .pdf extension
    if (!fileName.toLowerCase().endsWith('.pdf')) {
      fileName += '.pdf';
    }
    
    // Remove invalid characters
    fileName = fileName.replace(/[<>:"/\\|?*]/g, '_');
    
    // Prepend egx_pdfs directory (Chrome will create it if it doesn't exist)
    return `egx_pdfs/${fileName}`;
  } catch (e) {
    return 'egx_pdfs/document.pdf';
  }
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

// Handle download events - monitor download progress
chrome.downloads.onCreated.addListener((downloadItem) => {
  console.log(`[Background] 📥 Download created: ${downloadItem.filename} (ID: ${downloadItem.id})`);
  console.log(`[Background] URL: ${downloadItem.url}`);
  console.log(`[Background] State: ${downloadItem.state}`);
  
  // Track download
  if (downloadItem.url && downloadItem.url.includes('.pdf')) {
    const recordId = urlToRecordId.get(downloadItem.url);
    downloadTracker.set(downloadItem.id, {
      url: downloadItem.url,
      filename: downloadItem.filename,
      status: 'downloading',
      progress: 0,
      uploaded: false,
      recordId: recordId
    });
    urlToDownloadId.set(downloadItem.url, downloadItem.id);
    
    // Notify download page if open
    notifyDownloadPage(downloadItem.url, {
      status: 'downloading',
      progress: 0
    });
  }
});

chrome.downloads.onChanged.addListener((downloadDelta) => {
  const downloadId = downloadDelta.id;
  const tracked = downloadTracker.get(downloadId);
  
  if (!tracked) return;
  
  // Update progress
  if (downloadDelta.bytesReceived !== undefined && downloadDelta.totalBytes !== undefined) {
    const progress = downloadDelta.totalBytes > 0 
      ? Math.round((downloadDelta.bytesReceived / downloadDelta.totalBytes) * 100)
      : 0;
    tracked.progress = progress;
    
    notifyDownloadPage(tracked.url, {
      status: 'downloading',
      progress: progress
    });
  }
  
  // Handle state changes
  if (downloadDelta.state) {
    const newState = downloadDelta.state.current;
    console.log(`[Background] Download ${downloadId} state changed: ${newState}`);
    
    tracked.status = newState;
    
    if (newState === 'complete') {
      console.log(`[Background] ✅ Download completed: ${downloadId}`);
      tracked.status = 'completed';
      tracked.progress = 100;
      
      notifyDownloadPage(tracked.url, {
        status: 'completed',
        progress: 100
      });
      
      // Trigger auto-upload if enabled
      getConfig().then(config => {
        if (config.autoUpload) {
          // Upload will be handled by upload integration
          setTimeout(() => {
            chrome.runtime.sendMessage({
              type: 'uploadPDF',
              url: tracked.url,
              filename: tracked.filename
            });
          }, 1000);
        }
      });
      
    } else if (newState === 'interrupted') {
      console.error(`[Background] ❌ Download interrupted: ${downloadId}`);
      tracked.status = 'error';
      const error = downloadDelta.error ? downloadDelta.error.current : 'Download interrupted';
      tracked.error = error;
      
      notifyDownloadPage(tracked.url, {
        status: 'error',
        error: error
      });
      
      if (downloadDelta.error) {
        console.error(`[Background] Error: ${downloadDelta.error.current}`);
      }
    }
  }
});

// Notify download page of status changes
function notifyDownloadPage(url, statusUpdate) {
  // Since download-page.html is an extension page, use chrome.runtime.sendMessage
  // The page listens via chrome.runtime.onMessage
  const message = {
    type: 'EGX_EXTENSION_RESPONSE',
    action: 'downloadStatus',
    data: {
      url: url,
      ...statusUpdate
    }
  };
  
  console.log('[Background] Notifying download page:', message);
  
  // Try to send to extension page via runtime message
  chrome.runtime.sendMessage(message).catch((err) => {
    // Ignore errors - page might not be ready or not open
    console.log('[Background] Could not send message to download page (might not be open):', err);
  });
  
  // Also try to find the tab and send via tabs API (for extension pages opened as tabs)
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      if (tab.url && tab.url.includes('download-page.html')) {
        // For extension pages, we can't use chrome.tabs.sendMessage without content script
        // But chrome.runtime.sendMessage should work
        console.log('[Background] Found download page tab:', tab.id);
      }
    });
  });
}

// No need to inject - download-page.html is an extension page and can use chrome.runtime directly


