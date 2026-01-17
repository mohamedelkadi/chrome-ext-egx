# Service Account Setup for Google Drive Integration

This extension now uses **Service Account** authentication instead of OAuth, which is simpler for internal tools.

## ✅ Service Account Created

**Service Account Email:** `egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com`

**Key File:** `service-account-key.json` (in project root)

## Setup Instructions

### 1. Share Drive Folder with Service Account

1. Open Google Drive
2. Navigate to the folder where you want PDFs uploaded (or create a new folder)
3. Right-click the folder → **Share**
4. Add the service account email: `egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com`
5. Give it **Editor** permissions
6. Click **Send**

### 2. Configure Extension

1. Open the extension's Options page (right-click extension icon → Options)
2. In the **Google Drive** section:
   - Paste the contents of `service-account-key.json` into the **Service Account JSON Key** field
   - Set the **Folder Name** (e.g., "EGX PDFs")
   - Click **Save Service Account Key**
3. Click **Test Connection** to verify it works
4. Click **Save Settings**

### 3. Usage

Once configured, the extension will automatically:
- Upload downloaded PDFs to Google Drive
- Create the folder if it doesn't exist
- Handle token refresh automatically

## Security Notes

- The service account key is stored encrypted in Chrome's local storage
- Only the extension can access it
- The key file (`service-account-key.json`) should **NOT** be committed to git
- Keep the key file secure and don't share it publicly

## Troubleshooting

**"Authentication failed" error:**
- Verify the JSON key is correctly pasted
- Check that the service account email has access to the Drive folder
- Ensure Drive API is enabled in Google Cloud Console

**"Permission denied" error:**
- Make sure you shared the Drive folder with the service account email
- Verify the service account has Editor permissions

## Service Account Details

- **Project:** stockastic-458118
- **Service Account:** egx-chrome-extension
- **Key File:** service-account-key.json

