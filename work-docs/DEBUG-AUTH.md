# Debugging Google Drive Authentication

## Common Issues

### 1. Extension Not Loaded
- Make sure extension is reloaded after changes
- Go to `chrome://extensions/`
- Click reload button on the extension

### 2. Check Console for Errors

**Options Page Console:**
1. Open Options page
2. Right-click → Inspect
3. Check Console tab for errors

**Background Script Console:**
1. Go to `chrome://extensions/`
2. Find "EGX News PDF Extractor"
3. Click "service worker" link (or "Inspect views: service worker")
4. Check Console for errors

### 3. OAuth Configuration

The extension uses `chrome.identity` API which requires:
- `identity` permission in manifest.json ✅ (already added)
- OAuth client ID configured in Chrome Web Store (for published extensions)
- OR local OAuth setup for development

### 4. Local Development Setup

For local development, you need to:
1. Create OAuth 2.0 credentials in Google Cloud Console
2. Add the client ID to manifest.json

**Steps:**
1. Go to https://console.cloud.google.com/
2. Create a project (or use existing)
3. Enable Google Drive API
4. Create OAuth 2.0 credentials (OAuth client ID)
5. Application type: Chrome App
6. Copy the Client ID
7. Add to manifest.json:

```json
"oauth2": {
  "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
  "scopes": [
    "https://www.googleapis.com/auth/drive.file"
  ]
}
```

### 5. Testing Without OAuth Setup

If you don't want to set up OAuth credentials yet, you can test the flow by:
1. Checking browser console for errors
2. Verifying the message is being sent
3. Checking if background script receives the message

## Quick Test

Open browser console on options page and run:
```javascript
chrome.runtime.sendMessage({type: 'authenticateDrive'}, (response) => {
  console.log('Response:', response);
  console.log('Error:', chrome.runtime.lastError);
});
```

This will show if the message is being sent and what response (if any) is received.


