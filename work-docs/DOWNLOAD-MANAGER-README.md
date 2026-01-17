# EGX PDF Download Manager - User Guide

## Overview

The EGX PDF Download Manager is a Chrome extension that allows you to download PDF files from EGX and automatically upload them to Google Drive. It fetches PDF URLs from your API endpoint, manages downloads, and handles uploads with progress tracking.

## Features

- ✅ **Fetch PDF URLs** from your configured API endpoint
- ✅ **Download PDFs** automatically with progress tracking
- ✅ **Upload to Google Drive** using service account authentication
- ✅ **Track Status** for each PDF (pending, downloading, uploaded, error)
- ✅ **Batch Operations** - download/upload multiple PDFs at once
- ✅ **Real-time Updates** - see progress as files are processed

## Prerequisites

Before using the Download Manager, you need to configure:

1. **API Endpoint** - Your backend API that provides PDF URLs
2. **Service Account** - Google Cloud service account for Drive uploads
3. **Drive Folder** - Google Drive folder ID where PDFs will be uploaded

## Configuration

### Step 1: Configure API Settings

1. Click the extension icon and select **"Options"** (or right-click extension → Options)
2. In the **API Settings** section:
   - **API Base URL**: Enter your API endpoint (e.g., `http://localhost:8001`)
   - **API Key**: Enter your API credentials in `username:password` format (for Basic Auth)
   - **Fetch Status**: Select the status filter (e.g., `pending`, `completed`, or leave empty for all)

### Step 2: Configure Google Drive

1. In the **Google Drive Settings** section:
   - **Drive Folder ID**: Enter the Google Drive folder ID where PDFs should be uploaded
     - You can get this from the folder URL: `https://drive.google.com/drive/folders/FOLDER_ID`
     - Or just paste the full URL - the extension will extract the ID automatically
   - **Drive Folder Name**: (Optional) Display name for reference

2. **Service Account Setup**:
   - Click **"Save Service Account"** button
   - Paste your service account JSON key
   - Click **"Test Service Account"** to verify authentication
   - Click **"Test Drive Folder"** to verify folder access

### Step 3: Configure Upload Settings

1. **Auto Upload**: Enable to automatically upload PDFs after download completes
2. **Upload Retry Attempts**: Number of retry attempts if upload fails (default: 3)
3. **Upload Retry Delay**: Delay between retry attempts in milliseconds (default: 5000ms)

## Using the Download Manager

### Opening the Download Manager

1. Click the extension icon in Chrome
2. Click **"📄 Open Download Manager"** button
3. The Download Manager will open in a new tab

### Fetching PDF URLs

1. Click **"🔄 Fetch PDF URLs"** button
2. The extension will fetch PDF URLs from your configured API endpoint
3. PDFs will be listed with their current status

### Downloading PDFs

#### Download Individual PDFs

1. Click **"Download"** button next to any PDF in the list
2. The PDF will be downloaded to your `egx_pdfs` folder
3. Status will update to show download progress

#### Download All PDFs

1. Click **"📥 Open All in Tabs"** to open all PDFs in background tabs
2. Click **"⬇️ Download from Open Tabs"** to download all open PDF tabs
3. Or download each PDF individually using the Download button

### Uploading to Google Drive

#### Upload Individual PDFs

1. After a PDF is downloaded, click **"Upload"** button next to it
2. The PDF will be uploaded to your configured Google Drive folder
3. Status will update to show upload progress

#### Upload All Downloaded PDFs

1. Click **"☁️ Upload All to Cloud"** button
2. All downloaded PDFs will be uploaded sequentially
3. Progress is shown for each upload

### Status Indicators

- ⏳ **Pending** - PDF not yet downloaded
- ⬇️ **Downloading** - PDF download in progress
- ✅ **Downloaded** - PDF successfully downloaded
- ☁️ **Uploading** - PDF upload in progress
- ✅ **Uploaded** - PDF successfully uploaded to Drive
- ❌ **Error** - An error occurred (hover to see details)

## API Endpoint Requirements

Your API endpoint must return JSON in the following format:

```json
{
  "items": [
    {
      "id": 123,
      "pdf_url": "https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf",
      "status": "pending"
    }
  ],
  "total": 100,
  "page": 1,
  "page_size": 100,
  "total_pages": 1
}
```

### API Endpoint Details

- **Method**: GET
- **Endpoint**: `{API_BASE_URL}/egx-pdfs`
- **Authentication**: Basic Auth (username:password)
- **Query Parameters**:
  - `status` (optional): Filter by status (pending, completed, etc.)
  - `page`: Page number (default: 1)
  - `page_size`: Items per page (default: 100)

### Updating Records After Upload

After successful upload, the extension will automatically update the API record with:
- `status`: `"completed"`
- `scrapped_pdf_file_url`: Google Drive web view link

## Google Drive Setup

### Creating a Service Account

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing one
3. Enable **Google Drive API**
4. Create a **Service Account**:
   - Go to **IAM & Admin** → **Service Accounts**
   - Click **"Create Service Account"**
   - Fill in details and create
   - Click on the service account → **Keys** → **Add Key** → **Create New Key** → **JSON**
   - Download the JSON key file

### Setting Up Drive Folder

1. Create a folder in Google Drive (or use existing)
2. Right-click the folder → **Share**
3. Add your service account email (e.g., `egx-chrome-extension@your-project.iam.gserviceaccount.com`)
4. Give it **"Editor"** or **"Content Manager"** role
5. Copy the folder ID from the URL:
   - URL format: `https://drive.google.com/drive/folders/FOLDER_ID`
   - Or use the full URL - extension will extract the ID

### Important Notes

- **Service accounts cannot upload to personal Google Drive folders**
- You must use a **Google Workspace Shared Drive** or **Shared Drive folder**
- The service account must be added as a member of the Shared Drive with appropriate permissions

## Troubleshooting

### PDFs Not Fetching

- **Check API URL**: Verify the API Base URL is correct
- **Check API Key**: Ensure credentials are in `username:password` format
- **Check Network**: Ensure the API server is running and accessible
- **Check CORS**: API must allow requests from Chrome extensions

### Downloads Not Working

- **Check Permissions**: Extension needs download permissions
- **Check Folder**: Ensure `egx_pdfs` folder exists in Downloads
- **Check Browser**: Some browsers block multiple downloads

### Uploads Failing

- **Check Service Account**: Verify service account key is valid
- **Check Folder Access**: Ensure folder is shared with service account
- **Check Folder Type**: Must be Shared Drive folder (not personal Drive)
- **Check Permissions**: Service account needs "Editor" or "Content Manager" role
- **Check Quota**: Ensure Google Drive quota is not exceeded

### Common Error Messages

- **"Folder not found"**: Verify folder ID is correct and folder exists
- **"Access denied"**: Service account not added to folder or wrong permissions
- **"Storage quota exceeded"**: Google Drive storage is full
- **"Authentication failed"**: Service account key is invalid or expired

## File Naming

The extension automatically extracts the correct filename from the PDF URL:
- Original URL: `https://www.egx.com.eg/downloads/Bulletins/313171_1.pdf`
- Uploaded as: `313171_1.pdf`

Filenames are preserved exactly as they appear in the URL, ensuring consistency.

## Best Practices

1. **Test Configuration**: Always test API and Drive settings before bulk operations
2. **Monitor Progress**: Keep the Download Manager open to monitor progress
3. **Handle Errors**: Review error messages and retry failed operations
4. **Backup Data**: Keep backups of important PDFs
5. **Rate Limiting**: The extension includes delays between operations to avoid rate limits

## Support

For issues or questions:
1. Check the browser console for error messages
2. Verify all configuration settings
3. Test API endpoint independently
4. Test Drive folder access independently

## Version

Current version supports:
- Chrome/Edge extensions (Manifest V3)
- Google Drive API v3
- Basic Authentication for API
- Service Account authentication for Drive

