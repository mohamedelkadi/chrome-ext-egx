// Google Drive uploader with Service Account authentication

class DriveUploader {
  constructor() {
    // Service account auth will be loaded via importScripts in background.js
    // For content scripts, we'll use chrome.runtime.sendMessage to get tokens
  }

  // Get access token via service account (for use in content scripts)
  async authenticate() {
    // In content scripts, request token from background script
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'getDriveToken' }, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message });
        } else if (response && response.success) {
          resolve({ success: true, token: response.token });
        } else {
          resolve({ success: false, error: response?.error || 'Failed to get access token' });
        }
      });
    });
  }

  // Check if service account is configured
  async isAuthenticated() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['serviceAccountKey'], (result) => {
        resolve(!!result.serviceAccountKey);
      });
    });
  }

  // Get or create folder in Google Drive
  async getOrCreateFolder(folderName, parentFolderId = null) {
    const tokenResult = await this.authenticate();
    if (!tokenResult.success) {
      throw new Error(`Authentication failed: ${tokenResult.error}`);
    }
    
    const token = tokenResult.token;

    // First, try to find existing folder
    let query = `name='${folderName.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    if (parentFolderId) {
      query += ` and '${parentFolderId}' in parents`;
    } else {
      query += ` and 'root' in parents`;
    }

    const searchResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}`,
      {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }
    );

    if (searchResponse.ok) {
      const searchData = await searchResponse.json();
      if (searchData.files && searchData.files.length > 0) {
        console.log(`[Drive] Found existing folder: ${folderName}`);
        return searchData.files[0].id;
      }
    }

    // Create folder if not found
    console.log(`[Drive] Creating folder: ${folderName}`);
    const folderMetadata = {
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder'
    };
    
    if (parentFolderId) {
      folderMetadata.parents = [parentFolderId];
    } else {
      folderMetadata.parents = ['root'];
    }

    const createResponse = await fetch(
      'https://www.googleapis.com/drive/v3/files',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(folderMetadata)
      }
    );

    if (!createResponse.ok) {
      const errorText = await createResponse.text();
      throw new Error(`Failed to create folder: HTTP ${createResponse.status} - ${errorText}`);
    }

    const folderData = await createResponse.json();
    console.log(`[Drive] ✅ Folder created: ${folderName} (ID: ${folderData.id})`);
    return folderData.id;
  }

  // Upload file to Google Drive
  async uploadFile(sourceUrl, filename, folderId = null, folderName = null, retryAttempts = 3, retryDelay = 5000) {
    const tokenResult = await this.authenticate();
    if (!tokenResult.success) {
      return { success: false, error: `Authentication failed: ${tokenResult.error}` };
    }

    // Get or create folder if needed
    let targetFolderId = folderId;
    if (!targetFolderId && folderName) {
      try {
        targetFolderId = await this.getOrCreateFolder(folderName);
      } catch (error) {
        return { success: false, error: `Folder creation failed: ${error.message}` };
      }
    } else if (!targetFolderId) {
      targetFolderId = 'root';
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

        // Create file metadata
        const metadata = {
          name: filename
        };

        if (targetFolderId && targetFolderId !== 'root') {
          metadata.parents = [targetFolderId];
        }

        // Upload using multipart upload
        const formData = new FormData();
        formData.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
        formData.append('file', blob, filename);

        const uploadResponse = await fetch(
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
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
          throw new Error(`Drive upload failed: HTTP ${uploadResponse.status} - ${errorText}`);
        }

        const result = await uploadResponse.json();
        console.log(`[Drive] ✅ Upload successful: ${filename} (ID: ${result.id})`);
        return {
          success: true,
          filename: filename,
          fileId: result.id,
          webViewLink: result.webViewLink,
          size: blob.size,
          contentType: contentType
        };

      } catch (error) {
        attempt++;
        console.error(`[Drive] Upload attempt ${attempt} failed:`, error);

        if (attempt >= retryAttempts) {
          return { success: false, error: error.message, filename: filename };
        }

        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, retryDelay));
      }
    }
  }

  // Get config
  async getConfig() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['egxConfig'], (result) => {
        const defaultConfig = {
          driveFolderId: '',
          driveFolderName: 'EGX PDFs',
          uploadRetryAttempts: 3,
          uploadRetryDelay: 5000
        };
        resolve(result.egxConfig || defaultConfig);
      });
    });
  }
}

// Export singleton
const driveUploader = new DriveUploader();


