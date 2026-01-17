# Quick OAuth Setup - You're Almost Done!

## Current Status
✅ Project: `stockastic-458118`  
✅ Google Drive API: Enabled  
✅ Account: mohamedelkadi26@gmail.com  

## Next Step: Create OAuth Client

I've opened the Google Cloud Console for you. Here's what to do:

### In the Console (should be open now):

1. **Click "+ CREATE CREDENTIALS"** (top of the page)
2. **Select "OAuth client ID"**
3. **If prompted to configure consent screen:**
   - User Type: **External** (or Internal if you have Google Workspace)
   - App name: **EGX PDF Downloader**
   - User support email: **mohamedelkadi26@gmail.com**
   - Developer contact: **mohamedelkadi26@gmail.com**
   - Click **Save and Continue**
   - Scopes: Click **Add or Remove Scopes**
     - Search for: `drive.file`
     - Check: `https://www.googleapis.com/auth/drive.file`
     - Click **Update** → **Save and Continue**
   - Test users: Add **mohamedelkadi26@gmail.com**
   - Click **Save and Continue** → **Back to Dashboard**

4. **Create OAuth Client:**
   - Application type: **Chrome App**
   - Name: **EGX PDF Downloader Extension**
   - Click **Create**

5. **Copy the Client ID** (looks like: `123456789-abc...apps.googleusercontent.com`)

### Then Run This Command:

```bash
# Replace YOUR_CLIENT_ID with the actual Client ID you copied
./update-client-id.sh YOUR_CLIENT_ID.apps.googleusercontent.com
```

Or manually edit `manifest.json` and replace:
```json
"client_id": "YOUR_CLIENT_ID_HERE.apps.googleusercontent.com"
```
with your actual Client ID.

### Finally:
1. Reload extension in `chrome://extensions/`
2. Try "Authenticate with Google" again


