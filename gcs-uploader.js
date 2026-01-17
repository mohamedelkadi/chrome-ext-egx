// Google Cloud Storage uploader with OAuth 2.0

class GCSUploader {
  constructor() {
    this.oauthToken = null;
    this.tokenExpiry = null;
    this.uploadQueue = [];
    this.uploading = false;
  }

  // OAuth 2.0 authentication using chrome.identity
  async authenticate() {
    return new Promise((resolve, reject) => {
      // Check if we have a valid token
      chrome.storage.local.get(['gcsOAuthToken', 'gcsTokenExpiry'], (result) => {
        if (result.gcsOAuthToken && result.gcsTokenExpiry) {
          const expiry = new Date(result.gcsTokenExpiry);
          if (expiry > new Date()) {
            this.oauthToken = result.gcsOAuthToken;
            this.tokenExpiry = expiry;
            console.log('[GCS] Using cached OAuth token');
            resolve({ success: true, token: this.oauthToken });
            return;
          }
        }

        // Need to get new token
        console.log('[GCS] Requesting OAuth token...');
        
        // For GCS, we need to use OAuth 2.0 with Google Cloud scope
        // Note: This requires proper OAuth setup in Chrome extension
        const scopes = [
          'https://www.googleapis.com/auth/devstorage.full_control'
        ];
        
        chrome.identity.getAuthToken({
          interactive: true,
          scopes: scopes
        }, (token) => {
          if (chrome.runtime.lastError) {
            console.error('[GCS] OAuth error:', chrome.runtime.lastError);
            reject({ success: false, error: chrome.runtime.lastError.message });
            return;
          }

          if (token) {
            this.oauthToken = token;
            // Tokens typically expire in 1 hour
            this.tokenExpiry = new Date(Date.now() + 3600000);
            
            // Store token
            chrome.storage.local.set({
              gcsOAuthToken: token,
              gcsTokenExpiry: this.tokenExpiry.toISOString()
            }, () => {
              console.log('[GCS] OAuth token stored');
              resolve({ success: true, token: token });
            });
          } else {
            reject({ success: false, error: 'No token received' });
          }
        });
      });
    });
  }

  // Disconnect/remove OAuth token
  async disconnect() {
    return new Promise((resolve) => {
      if (this.oauthToken) {
        chrome.identity.removeCachedAuthToken({
          token: this.oauthToken
        }, () => {
          this.oauthToken = null;
          this.tokenExpiry = null;
          chrome.storage.local.remove(['gcsOAuthToken', 'gcsTokenExpiry'], () => {
            console.log('[GCS] OAuth token removed');
            resolve({ success: true });
          });
        });
      } else {
        chrome.storage.local.remove(['gcsOAuthToken', 'gcsTokenExpiry'], () => {
          resolve({ success: true });
        });
      }
    });
  }

  // Check if authenticated
  async isAuthenticated() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['gcsOAuthToken', 'gcsTokenExpiry'], (result) => {
        if (result.gcsOAuthToken && result.gcsTokenExpiry) {
          const expiry = new Date(result.gcsTokenExpiry);
          if (expiry > new Date()) {
            this.oauthToken = result.gcsOAuthToken;
            this.tokenExpiry = expiry;
            resolve(true);
            return;
          }
        }
        resolve(false);
      });
    });
  }

  // Get upload URL for GCS
  getUploadUrl(bucket, filename, pathPrefix = '') {
    const path = pathPrefix ? `${pathPrefix}/${filename}` : filename;
    // GCS JSON API upload URL
    return `https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${encodeURIComponent(path)}`;
  }

  // Upload file to GCS
  async uploadFile(filePath, url, filename, retryAttempts = 3, retryDelay = 5000) {
    // Ensure authenticated
    const authResult = await this.authenticate();
    if (!authResult.success) {
      throw new Error(`Authentication failed: ${authResult.error}`);
    }

    // Read file
    return new Promise((resolve, reject) => {
      // Get file from downloads API
      chrome.downloads.search({
        filename: filePath
      }, (downloads) => {
        if (downloads.length === 0) {
          reject(new Error('File not found in downloads'));
          return;
        }

        const downloadItem = downloads[0];
        const fullPath = downloadItem.filename;

        // Read file using FileReader API (via content script or fetch)
        // For background script, we need to use fetch with file:// protocol won't work
        // So we'll need to read via the download URL or use a different approach
        
        // Alternative: Use fetch to download the file again from its URL
        // But we need the original URL
        // Better: Use chrome.downloads API to get file data
        
        // For now, we'll use the original URL to fetch the file
        // This requires the file to still be accessible via URL
        this.uploadFromUrl(url, filename, bucket, pathPrefix, retryAttempts, retryDelay)
          .then(resolve)
          .catch(reject);
      });
    });
  }

  // Upload from URL (alternative method)
  async uploadFromUrl(sourceUrl, filename, bucket, pathPrefix = '', retryAttempts = 3, retryDelay = 5000) {
    const config = await this.getConfig();
    const uploadUrl = this.getUploadUrl(bucket || config.gcsBucket, filename, pathPrefix || config.gcsPathPrefix);
    
    let attempt = 0;
    
    while (attempt < retryAttempts) {
      try {
        // Ensure authenticated
        const authResult = await this.authenticate();
        if (!authResult.success) {
          throw new Error(`Authentication failed: ${authResult.error}`);
        }

        // First, fetch the file from source URL
        const fileResponse = await fetch(sourceUrl);
        if (!fileResponse.ok) {
          throw new Error(`Failed to fetch file: HTTP ${fileResponse.status}`);
        }

        const blob = await fileResponse.blob();
        const contentType = blob.type || 'application/pdf';

        // Upload to GCS
        const uploadResponse = await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.oauthToken}`,
            'Content-Type': contentType,
            'Content-Length': blob.size.toString()
          },
          body: blob
        });

        if (!uploadResponse.ok) {
          const errorText = await uploadResponse.text();
          throw new Error(`GCS upload failed: HTTP ${uploadResponse.status} - ${errorText}`);
        }

        const result = await uploadResponse.json();
        console.log(`[GCS] ✅ Upload successful: ${filename}`);
        return {
          success: true,
          filename: filename,
          gcsPath: result.name,
          size: blob.size,
          contentType: contentType
        };

      } catch (error) {
        attempt++;
        console.error(`[GCS] Upload attempt ${attempt} failed:`, error);
        
        if (attempt >= retryAttempts) {
          return {
            success: false,
            error: error.message,
            filename: filename
          };
        }

        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, retryDelay));
      }
    }
  }

  // Upload from local file path (reads from downloads folder)
  async uploadFromLocalPath(localPath, filename, bucket, pathPrefix = '', retryAttempts = 3, retryDelay = 5000) {
    // This is more complex - we need to read the file from the filesystem
    // Chrome extensions can't directly read files, so we need to:
    // 1. Use chrome.downloads API to get file info
    // 2. Or use a content script to read the file
    // 3. Or use the original URL to fetch it
    
    // For now, we'll use the uploadFromUrl method which requires the original URL
    // This will be called from background.js with the original URL
    throw new Error('uploadFromLocalPath not implemented - use uploadFromUrl instead');
  }

  // Get config
  async getConfig() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['egxConfig'], (result) => {
        const defaultConfig = {
          gcsBucket: 'egx-pdfs',
          gcsPathPrefix: '',
          uploadRetryAttempts: 3,
          uploadRetryDelay: 5000
        };
        resolve(result.egxConfig || defaultConfig);
      });
    });
  }
}

// Export singleton
const gcsUploader = new GCSUploader();


