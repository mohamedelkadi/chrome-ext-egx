// Options page logic for EGX PDF Downloader

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  // Options page uses chrome.storage directly (config.js is loaded but not used here)
  await loadSettings();
  setupEventListeners();
  checkServiceAccountStatus();
});

async function loadSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['egxConfig', 'serviceAccountKey'], (result) => {
      const config = result.egxConfig || {};
      
      // Load API settings
      document.getElementById('apiBaseUrl').value = config.apiBaseUrl || 'http://localhost:8001';
      document.getElementById('apiKey').value = config.apiKey || '';
      document.getElementById('fetchStatus').value = config.fetchStatus || 'pending';
      
      // Update API auth status
      updateApiAuthStatus(!!config.apiKey);
      
      // Load Drive settings
      document.getElementById('driveFolderName').value = config.driveFolderName || 'EGX PDFs';
      document.getElementById('driveFolderId').value = config.driveFolderId || '';
      
      // Load service account key (masked for display)
      if (result.serviceAccountKey) {
        try {
          const keyObj = JSON.parse(result.serviceAccountKey);
          // Show masked version: just show email and project
          const maskedKey = {
            type: keyObj.type,
            project_id: keyObj.project_id,
            client_email: keyObj.client_email,
            private_key: '***MASKED***',
            private_key_id: '***MASKED***'
          };
          document.getElementById('serviceAccountKey').value = JSON.stringify(maskedKey, null, 2);
          
          // Show service account email in the UI
          const emailDiv = document.getElementById('serviceAccountEmail');
          const emailValue = document.getElementById('serviceAccountEmailValue');
          if (emailDiv && emailValue && keyObj.client_email) {
            emailValue.textContent = keyObj.client_email;
            emailDiv.style.display = 'block';
          }
        } catch (e) {
          // If parsing fails, show placeholder
          document.getElementById('serviceAccountKey').placeholder = 'Service account key is configured';
        }
      }
      
      // Load download settings
      document.getElementById('autoUpload').checked = config.autoUpload !== false;
      document.getElementById('downloadDelay').value = config.downloadDelay || 3000;
      
      // Load upload settings
      document.getElementById('uploadRetryAttempts').value = config.uploadRetryAttempts || 3;
      document.getElementById('uploadRetryDelay').value = config.uploadRetryDelay || 5000;
      
      // Update service account status
      checkServiceAccountStatus();
      
      resolve();
    });
  });
}

function setupEventListeners() {
  // Save settings
  document.getElementById('saveSettings').addEventListener('click', saveSettings);
  
  // Reset settings
  document.getElementById('resetSettings').addEventListener('click', resetSettings);
  
  // Test endpoint
  document.getElementById('testEndpoint').addEventListener('click', testEndpoint);
  
  // Service Account
  document.getElementById('saveServiceAccount').addEventListener('click', saveServiceAccount);
  document.getElementById('testServiceAccount').addEventListener('click', testServiceAccount);
  document.getElementById('removeServiceAccount').addEventListener('click', removeServiceAccount);
  
  // Drive Folder Test
  document.getElementById('testDriveFolder').addEventListener('click', testDriveFolder);
  
  // API Key field change listener
  document.getElementById('apiKey').addEventListener('input', () => {
    updateApiAuthStatus(!!document.getElementById('apiKey').value);
  });
  
  // Toggle password visibility
  const toggleApiKeyBtn = document.getElementById('toggleApiKey');
  const apiKeyInput = document.getElementById('apiKey');
  toggleApiKeyBtn.addEventListener('click', () => {
    if (apiKeyInput.type === 'password') {
      apiKeyInput.type = 'text';
      toggleApiKeyBtn.textContent = '🙈 Hide';
    } else {
      apiKeyInput.type = 'password';
      toggleApiKeyBtn.textContent = '👁️ Show';
    }
  });
}

// Extract folder ID from URL or return as-is if already an ID
function extractFolderId(folderIdOrUrl) {
  if (!folderIdOrUrl) return '';
  
  const input = folderIdOrUrl.trim();
  
  // If it's already just an ID (no slashes or special chars), return as-is
  if (!input.includes('/') && !input.includes('?')) {
    return input;
  }
  
  // Try to extract from URL
  // Pattern: https://drive.google.com/drive/folders/FOLDER_ID
  const match = input.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return match[1];
  }
  
  // If no match, try to extract any alphanumeric string that looks like an ID
  // Google Drive folder IDs are typically 33 characters, alphanumeric with dashes/underscores
  const idMatch = input.match(/([a-zA-Z0-9_-]{25,})/);
  if (idMatch && idMatch[1]) {
    return idMatch[1];
  }
  
  // Return as-is if we can't extract
  return input;
}

async function saveSettings() {
    let driveFolderIdInput = document.getElementById('driveFolderId').value.trim();
    
    // Extract folder ID from URL if full URL was provided
    const driveFolderId = extractFolderId(driveFolderIdInput);
    
    // Update the input field to show the extracted ID
    if (driveFolderId !== driveFolderIdInput && driveFolderId) {
      document.getElementById('driveFolderId').value = driveFolderId;
      console.log('Extracted folder ID from URL:', driveFolderId);
    }
    
    const config = {
      apiBaseUrl: document.getElementById('apiBaseUrl').value.trim(),
      apiKey: document.getElementById('apiKey').value.trim(),
      fetchStatus: document.getElementById('fetchStatus').value.trim() || null,
      driveFolderName: document.getElementById('driveFolderName').value.trim(),
      driveFolderId: driveFolderId,
      autoUpload: document.getElementById('autoUpload').checked,
      downloadDelay: parseInt(document.getElementById('downloadDelay').value) || 3000,
      uploadRetryAttempts: parseInt(document.getElementById('uploadRetryAttempts').value) || 3,
      uploadRetryDelay: parseInt(document.getElementById('uploadRetryDelay').value) || 5000
    };
    
    // Validate
    if (!config.apiBaseUrl) {
      showStatus('saveStatus', 'error', 'API Base URL is required');
      return;
    }
    
    // Folder ID is required (folder name is deprecated for service accounts)
    if (!config.driveFolderId) {
      showStatus('saveStatus', 'error', 'Drive Folder ID is required. Service accounts cannot create folders.');
      return;
    }
  
  // Save
  chrome.storage.local.set({ egxConfig: config }, () => {
    updateApiAuthStatus(!!config.apiKey);
    showStatus('saveStatus', 'success', 'Settings saved successfully!');
  });
}

async function resetSettings() {
  if (!confirm('Are you sure you want to reset all settings to defaults?')) {
    return;
  }
  
    const defaultConfig = {
      apiBaseUrl: 'http://localhost:8001',
      apiKey: '',
      fetchStatus: 'pending',
      driveFolderId: '',
      driveFolderName: 'EGX PDFs',
      autoUpload: true,
      downloadDelay: 3000,
      uploadRetryAttempts: 3,
      uploadRetryDelay: 5000
    };
  
  chrome.storage.local.set({ egxConfig: defaultConfig }, () => {
    loadSettings();
    showStatus('saveStatus', 'success', 'Settings reset to defaults');
  });
}

async function testEndpoint() {
  const apiBaseUrl = document.getElementById('apiBaseUrl').value.trim();
  const apiKey = document.getElementById('apiKey').value.trim();
  
  if (!apiBaseUrl) {
    showStatus('endpointStatus', 'error', 'Please enter an API Base URL');
    return;
  }
  
  showStatus('endpointStatus', 'info', 'Testing API connection...');
  
  // Send message to background script to test endpoint
  chrome.runtime.sendMessage({
    type: 'testEndpoint',
    apiBaseUrl: apiBaseUrl,
    apiKey: apiKey
  }, (response) => {
    if (chrome.runtime.lastError) {
      showStatus('endpointStatus', 'error', `Error: ${chrome.runtime.lastError.message}`);
    } else if (response && response.success) {
      showStatus('endpointStatus', 'success', `✅ API connected! ${response.message || `Found ${response.count || 0} items`}`);
    } else {
      showStatus('endpointStatus', 'error', response?.error || 'Failed to connect to API');
    }
  });
}

async function saveServiceAccount() {
  const jsonKey = document.getElementById('serviceAccountKey').value.trim();
  
  if (!jsonKey) {
    showStatus('driveStatus', 'error', 'Please paste your service account JSON key');
    return;
  }
  
  showStatus('driveStatus', 'info', 'Validating and saving service account key...');
  
  try {
    await serviceAccountAuth.saveServiceAccountKey(jsonKey);
    checkServiceAccountStatus();
    showStatus('driveStatus', 'success', '✅ Service account key saved successfully!');
    
    // Clear the textarea for security (key is stored)
    document.getElementById('serviceAccountKey').value = '';
    document.getElementById('serviceAccountKey').placeholder = 'Service account key is configured (hidden for security)';
  } catch (error) {
    console.error('Failed to save service account:', error);
    showStatus('driveStatus', 'error', `Error: ${error.message}`);
  }
}

async function testServiceAccount() {
  showStatus('driveStatus', 'info', 'Testing service account connection...');
  
  try {
    const tokenResult = await serviceAccountAuth.getAccessToken();
    if (tokenResult.success) {
      // Test by making a simple Drive API call
      const response = await fetch('https://www.googleapis.com/drive/v3/about?fields=user', {
        headers: {
          'Authorization': `Bearer ${tokenResult.token}`
        }
      });
      
      if (response.ok) {
        const data = await response.json();
        showStatus('driveStatus', 'success', `✅ Connection successful! Service account: ${serviceAccountAuth.serviceAccountKey?.client_email || 'configured'}`);
      } else {
        const errorText = await response.text();
        showStatus('driveStatus', 'error', `Connection test failed: HTTP ${response.status} - ${errorText}`);
      }
    } else {
      showStatus('driveStatus', 'error', `Failed to get access token: ${tokenResult.error}`);
    }
  } catch (error) {
    console.error('Test failed:', error);
    showStatus('driveStatus', 'error', `Test failed: ${error.message}`);
  }
}

async function removeServiceAccount() {
  if (!confirm('Are you sure you want to remove the service account key? This will disable Google Drive uploads.')) {
    return;
  }
  
  try {
    await serviceAccountAuth.removeServiceAccountKey();
    document.getElementById('serviceAccountKey').value = '';
    document.getElementById('serviceAccountKey').placeholder = 'Paste your service account JSON key here...';
    checkServiceAccountStatus();
    showStatus('driveStatus', 'success', 'Service account key removed');
  } catch (error) {
    console.error('Failed to remove service account:', error);
    showStatus('driveStatus', 'error', `Error: ${error.message}`);
  }
}

async function testDriveFolder() {
  const folderIdInput = document.getElementById('driveFolderId').value.trim();
  const statusDiv = document.getElementById('driveFolderStatus');
  
  if (!folderIdInput) {
    showStatus('driveFolderStatus', 'error', 'Please enter a Folder ID first');
    return;
  }
  
  showStatus('driveFolderStatus', 'info', 'Testing folder access...');
  
  chrome.runtime.sendMessage({
    type: 'testDriveFolder',
    folderId: folderIdInput
  }, (response) => {
    if (chrome.runtime.lastError) {
      showStatus('driveFolderStatus', 'error', `Error: ${chrome.runtime.lastError.message}`);
    } else if (response && response.success) {
      showStatus('driveFolderStatus', 'success', response.message || '✅ Folder accessible!');
    } else {
      showStatus('driveFolderStatus', 'error', response?.error || 'Failed to access folder');
    }
  });
}

async function checkServiceAccountStatus() {
  const configured = await serviceAccountAuth.isConfigured();
  updateServiceAccountStatus(configured);
}

function updateServiceAccountStatus(configured) {
  const indicator = document.getElementById('oauthIndicator');
  const status = document.getElementById('oauthStatus');
  
  if (configured && serviceAccountAuth.serviceAccountKey) {
    indicator.className = 'indicator connected';
    status.textContent = `Configured: ${serviceAccountAuth.serviceAccountKey.client_email}`;
  } else {
    indicator.className = 'indicator disconnected';
    status.textContent = 'Not configured';
  }
}

function updateApiAuthStatus(configured) {
  const indicator = document.getElementById('apiAuthIndicator');
  const status = document.getElementById('apiAuthStatus');
  const apiKeyInput = document.getElementById('apiKey');
  
  if (configured && apiKeyInput.value) {
    indicator.className = 'indicator connected';
    const apiKey = apiKeyInput.value;
    // Always use Basic Auth - show username part if available
    if (apiKey.includes(':')) {
      const username = apiKey.split(':')[0];
      status.textContent = `Configured (Basic Auth): ${username}...`;
    } else {
      status.textContent = `Configured (Basic Auth)`;
    }
  } else {
    indicator.className = 'indicator disconnected';
    status.textContent = 'Not configured - Enter credentials above';
  }
}

function showStatus(elementId, type, message) {
  const element = document.getElementById(elementId);
  if (!element) return;
  
  element.textContent = message;
  element.className = `status ${type}`;
  element.style.display = 'block';
  
  // Add inline styles for better visibility
  if (type === 'success') {
    element.style.background = '#d4edda';
    element.style.color = '#155724';
    element.style.border = '1px solid #c3e6cb';
    element.style.padding = '8px';
    element.style.borderRadius = '4px';
  } else if (type === 'error') {
    element.style.background = '#f8d7da';
    element.style.color = '#721c24';
    element.style.border = '1px solid #f5c6cb';
    element.style.padding = '8px';
    element.style.borderRadius = '4px';
  } else if (type === 'info') {
    element.style.background = '#d1ecf1';
    element.style.color = '#0c5460';
    element.style.border = '1px solid #bee5eb';
    element.style.padding = '8px';
    element.style.borderRadius = '4px';
  }
  
  // Clear after 5 seconds for success/info
  if (type === 'success' || type === 'info') {
    setTimeout(() => {
      element.className = '';
      element.textContent = '';
    }, 5000);
  }
}

