# Google Drive OAuth Setup Instructions

## Why This Error Occurs

Chrome extensions using `chrome.identity.getAuthToken` require OAuth2 credentials to be configured in the manifest.json file. This is a security requirement by Chrome.

## Solution: Set Up OAuth2 Credentials

### Step 1: Create Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project (or select existing)
3. Note your project name

### Step 2: Enable Google Drive API

1. In Google Cloud Console, go to **APIs & Services** → **Library**
2. Search for "Google Drive API"
3. Click **Enable**

### Step 3: Create OAuth 2.0 Credentials

1. Go to **APIs & Services** → **Credentials**
2. Click **+ CREATE CREDENTIALS** → **OAuth client ID**
3. If prompted, configure OAuth consent screen:
   - User Type: **External** (for testing) or **Internal** (for Google Workspace)
   - App name: "EGX PDF Downloader"
   - User support email: Your email
   - Developer contact: Your email
   - Click **Save and Continue**
   - Scopes: Add `https://www.googleapis.com/auth/drive.file`
   - Click **Save and Continue**
   - Test users: Add your Google account email
   - Click **Save and Continue**
   - Click **Back to Dashboard**

4. Create OAuth Client ID:
   - Application type: **Chrome App**
   - Name: "EGX PDF Downloader Extension"
   - Click **Create**
   - **Copy the Client ID** (looks like: `123456789-abcdefghijklmnop.apps.googleusercontent.com`)

### Step 4: Get Your Extension ID

1. Go to `chrome://extensions/`
2. Find "EGX News PDF Extractor"
3. Copy the **Extension ID** (looks like: `kehiianfnhkgaihjdpomoiakpebdacbh`)

### Step 5: Update manifest.json

1. Open `manifest.json`
2. Add the OAuth2 configuration:

```json
{
  "manifest_version": 3,
  ...
  "oauth2": {
    "client_id": "YOUR_CLIENT_ID_HERE.apps.googleusercontent.com",
    "scopes": [
      "https://www.googleapis.com/auth/drive.file"
    ]
  },
  ...
}
```

Replace `YOUR_CLIENT_ID_HERE` with the Client ID from Step 3.

### Step 6: Reload Extension

1. Go to `chrome://extensions/`
2. Click **Reload** on your extension
3. Try "Authenticate with Google" again

## Alternative: Use launchWebAuthFlow (More Complex)

If you don't want to set up OAuth2 credentials, you can use `chrome.identity.launchWebAuthFlow` instead, but it requires:
- Setting up a redirect URI
- More complex token handling
- Not recommended for this use case

## Troubleshooting

### "Invalid OAuth2 Client ID"
- Make sure the Client ID is correct in manifest.json
- Make sure there are no extra spaces or quotes
- Reload the extension after making changes

### "Access blocked: This app's request is invalid"
- Make sure Google Drive API is enabled
- Make sure the OAuth consent screen is configured
- Make sure your email is added as a test user (if app is in testing mode)

### "Redirect URI mismatch"
- For Chrome extensions, the redirect URI is automatically handled
- Make sure you selected "Chrome App" as the application type

## Quick Test

After setup, the authentication should:
1. Open a Google sign-in popup
2. Ask for permission to access Google Drive
3. Store the token for future use


