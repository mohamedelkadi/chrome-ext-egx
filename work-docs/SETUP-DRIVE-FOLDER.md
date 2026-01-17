# Setup Google Drive Folder for Service Account

## Service Account Email
**egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com**

## Steps to Create and Share Folder

### Option 1: Manual Setup (Recommended)

1. **Go to Google Drive**: https://drive.google.com
2. **Create a new folder**:
   - Click "New" → "Folder"
   - Name it: `EGX PDFs`
   - Click "Create"

3. **Share the folder with the service account**:
   - Right-click the folder → "Share"
   - In the "Add people and groups" field, enter:
     ```
     egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com
     ```
   - Set permission to "Editor" (or "Viewer" if you only want read access)
   - Click "Send" (you can uncheck "Notify people" since it's a service account)

4. **Get the Folder ID**:
   - Open the folder
   - Look at the URL: `https://drive.google.com/drive/folders/FOLDER_ID_HERE`
   - Copy the `FOLDER_ID_HERE` part

5. **Update Extension Configuration**:
   - Open extension options page
   - Paste the Folder ID in the "Drive Folder ID" field
   - Save settings

### Option 2: Using Script (Requires Drive API Access)

If you have Drive API access configured:

```bash
python3 create-drive-folder.py
```

This will:
- Create the folder "EGX PDFs"
- Share it with the service account
- Output the Folder ID

## Verify Setup

After sharing the folder, verify:
1. The service account email has access (check folder sharing settings)
2. The Folder ID is correctly entered in extension settings
3. Test an upload from the extension

## Troubleshooting

**Error: "Service Accounts do not have storage quota"**
- Solution: You MUST share a folder with the service account. Service accounts cannot create folders or upload to root.

**Error: "Folder not found"**
- Solution: Make sure the Folder ID is correct and the folder is shared with the service account email.

**Error: "Permission denied"**
- Solution: Make sure the folder is shared with "Editor" or "Writer" permission (not just "Viewer").

