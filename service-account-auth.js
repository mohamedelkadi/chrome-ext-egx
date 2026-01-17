// Service Account Authentication for Google Drive
// Generates JWT tokens and exchanges them for access tokens

class ServiceAccountAuth {
  constructor() {
    this.serviceAccountKey = null;
    this.accessToken = null;
    this.tokenExpiry = null;
  }

  // Load service account key from storage
  async loadServiceAccountKey() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['serviceAccountKey'], (result) => {
        if (result.serviceAccountKey) {
          try {
            this.serviceAccountKey = JSON.parse(result.serviceAccountKey);
            resolve(true);
          } catch (error) {
            console.error('[ServiceAccount] Failed to parse service account key:', error);
            resolve(false);
          }
        } else {
          resolve(false);
        }
      });
    });
  }

  // Save service account key to storage
  async saveServiceAccountKey(jsonKey) {
    return new Promise((resolve, reject) => {
      try {
        // Validate JSON
        const parsed = JSON.parse(jsonKey);
        if (!parsed.type || parsed.type !== 'service_account') {
          reject(new Error('Invalid service account key: must be a service account JSON'));
          return;
        }
        if (!parsed.private_key || !parsed.client_email || !parsed.project_id) {
          reject(new Error('Invalid service account key: missing required fields'));
          return;
        }

        // Store as string
        chrome.storage.local.set({ serviceAccountKey: jsonKey }, () => {
          this.serviceAccountKey = parsed;
          resolve(true);
        });
      } catch (error) {
        reject(new Error(`Invalid JSON: ${error.message}`));
      }
    });
  }

  // Remove service account key
  async removeServiceAccountKey() {
    return new Promise((resolve) => {
      chrome.storage.local.remove(['serviceAccountKey', 'serviceAccountToken', 'serviceAccountTokenExpiry'], () => {
        this.serviceAccountKey = null;
        this.accessToken = null;
        this.tokenExpiry = null;
        resolve(true);
      });
    });
  }

  // Check if service account is configured
  async isConfigured() {
    if (this.serviceAccountKey) {
      return true;
    }
    return await this.loadServiceAccountKey();
  }

  // Generate JWT token for service account
  async generateJWT() {
    if (!this.serviceAccountKey) {
      const loaded = await this.loadServiceAccountKey();
      if (!loaded) {
        throw new Error('Service account key not configured');
      }
    }

    const now = Math.floor(Date.now() / 1000);
    const expiry = now + 3600; // 1 hour

    // JWT header
    const header = {
      alg: 'RS256',
      typ: 'JWT'
    };

    // JWT claim set
    const claimSet = {
      iss: this.serviceAccountKey.client_email,
      scope: 'https://www.googleapis.com/auth/drive', // Full Drive API access (required for Shared Drives)
      aud: 'https://oauth2.googleapis.com/token',
      exp: expiry,
      iat: now
    };

    // Encode header and claim set
    const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
    const encodedClaimSet = this.base64UrlEncode(JSON.stringify(claimSet));
    const unsignedToken = `${encodedHeader}.${encodedClaimSet}`;

    // Sign with private key
    const privateKey = this.serviceAccountKey.private_key;
    const signature = await this.signJWT(unsignedToken, privateKey);
    // Signature is a Uint8Array, convert to base64 URL encoding
    const encodedSignature = this.base64UrlEncodeFromBytes(signature);

    return `${unsignedToken}.${encodedSignature}`;
  }

  // Sign JWT using Web Crypto API
  async signJWT(unsignedToken, privateKeyPEM) {
    try {
      // Convert PEM to CryptoKey
      const pemHeader = '-----BEGIN PRIVATE KEY-----';
      const pemFooter = '-----END PRIVATE KEY-----';
      
      // Remove headers and normalize whitespace (handle \n in JSON)
      let pemContents = privateKeyPEM
        .replace(pemHeader, '')
        .replace(pemFooter, '')
        .replace(/\\n/g, '\n')  // Handle escaped newlines from JSON
        .replace(/\r/g, '')      // Remove carriage returns
        .replace(/\n/g, '')      // Remove newlines
        .replace(/\s/g, '');     // Remove all remaining whitespace
      
      if (!pemContents || pemContents.length === 0) {
        throw new Error('Invalid private key: empty after parsing');
      }
      
      const binaryDer = this.base64ToArrayBuffer(pemContents);
      
      const cryptoKey = await crypto.subtle.importKey(
        'pkcs8',
        binaryDer,
        {
          name: 'RSASSA-PKCS1-v1_5',
          hash: 'SHA-256'
        },
        false,
        ['sign']
      );

      // Sign the token
      const encoder = new TextEncoder();
      const data = encoder.encode(unsignedToken);
      const signature = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        cryptoKey,
        data
      );

      return new Uint8Array(signature);
    } catch (error) {
      console.error('[ServiceAccount] Signing error:', error);
      console.error('[ServiceAccount] Private key preview:', privateKeyPEM.substring(0, 50) + '...');
      throw new Error(`Failed to sign JWT: ${error.message}`);
    }
  }

  // Exchange JWT for access token
  async exchangeJWTForAccessToken(jwt) {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Token exchange failed: HTTP ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    return {
      access_token: data.access_token,
      expires_in: data.expires_in || 3600,
      token_type: data.token_type || 'Bearer'
    };
  }

  // Get access token (generates new one if expired)
  async getAccessToken(forceRefresh = false) {
    console.log('[ServiceAccount] Getting access token (forceRefresh:', forceRefresh, ')...');
    
    // If force refresh, clear cache
    if (forceRefresh) {
      this.accessToken = null;
      this.tokenExpiry = null;
      chrome.storage.local.remove(['serviceAccountToken', 'serviceAccountTokenExpiry']);
    }
    
    // Check if we have a valid cached token
    if (!forceRefresh && this.accessToken && this.tokenExpiry) {
      if (new Date() < this.tokenExpiry) {
        console.log('[ServiceAccount] Using cached token');
        return { success: true, token: this.accessToken };
      }
    }

    // Try to load from storage (only if not forcing refresh)
    if (!forceRefresh) {
      const stored = await new Promise((resolve) => {
        chrome.storage.local.get(['serviceAccountToken', 'serviceAccountTokenExpiry'], (result) => {
          if (result.serviceAccountToken && result.serviceAccountTokenExpiry) {
            const expiry = new Date(result.serviceAccountTokenExpiry);
            if (expiry > new Date()) {
              resolve({ token: result.serviceAccountToken, expiry: expiry });
            } else {
              resolve(null);
            }
          } else {
            resolve(null);
          }
        });
      });

      if (stored) {
        console.log('[ServiceAccount] Using stored token');
        this.accessToken = stored.token;
        this.tokenExpiry = stored.expiry;
        return { success: true, token: this.accessToken };
      }
    }

    // Generate new token
    try {
      console.log('[ServiceAccount] Generating JWT...');
      const jwt = await this.generateJWT();
      console.log('[ServiceAccount] JWT generated, length:', jwt.length);
      console.log('[ServiceAccount] JWT preview:', jwt.substring(0, 50) + '...');
      
      console.log('[ServiceAccount] Exchanging JWT for access token...');
      const tokenData = await this.exchangeJWTForAccessToken(jwt);
      console.log('[ServiceAccount] Access token received');
      
      this.accessToken = tokenData.access_token;
      this.tokenExpiry = new Date(Date.now() + (tokenData.expires_in * 1000) - 60000); // 1 minute buffer

      // Store token
      chrome.storage.local.set({
        serviceAccountToken: this.accessToken,
        serviceAccountTokenExpiry: this.tokenExpiry.toISOString()
      });

      return { success: true, token: this.accessToken };
    } catch (error) {
      console.error('[ServiceAccount] Failed to get access token:', error);
      console.error('[ServiceAccount] Error details:', error);
      return { success: false, error: error.message };
    }
  }

  // Base64 URL encoding (for strings)
  base64UrlEncode(str) {
    if (typeof str !== 'string') {
      // If it's a Uint8Array, convert to base64 first
      if (str instanceof Uint8Array) {
        return this.base64UrlEncodeFromBytes(str);
      }
      str = String(str);
    }
    const base64 = btoa(unescape(encodeURIComponent(str)));
    return base64
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  // Base64 URL encoding from Uint8Array (for binary data like signatures)
  base64UrlEncodeFromBytes(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    return base64
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  // Base64 to ArrayBuffer
  base64ToArrayBuffer(base64) {
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }
}

// Export singleton
const serviceAccountAuth = new ServiceAccountAuth();

