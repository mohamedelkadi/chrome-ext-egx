# Shared Drive Setup Instructions

## ⚠️ IMPORTANT: Add Service Account to Shared Drive

The service account **MUST** be added as a member of the Shared Drive, not just shared with the folder.

## Steps to Add Service Account to Shared Drive

1. **Open the Shared Drive:**
   - Go to: https://drive.google.com/drive/folders/0AG_fnFFmchhYUk9PVA
   - Or navigate to Google Drive → Shared drives → Your Shared Drive

2. **Add the Service Account as a Member:**
   - Click on the **"Manage members"** button (or the share icon)
   - Click **"Add members"**
   - Enter the service account email:
     ```
     egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com
     ```
   - **IMPORTANT:** Set the role to **"Content Manager"** or **"Manager"**
     - Do NOT use "Commenter" or "Viewer"
     - "Content Manager" is recommended (allows uploads but not drive management)
   - Click **"Send"** (you can uncheck "Notify people" since it's a service account)

3. **Verify the Setup:**
   - The service account should now appear in the Shared Drive members list
   - You can verify by running: `python3 check-shared-drive-permissions.py`

## Why This is Required

Service accounts cannot upload to personal Google Drive folders, even when shared. They can ONLY upload to:
- Google Workspace Shared Drives (where they are members)
- Files/folders within Shared Drives

## Service Account Email

```
egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com
```

## Troubleshooting

**Still getting 403 error?**
- Make sure the service account is added as a **member** of the Shared Drive (not just shared with a folder)
- Verify the role is "Content Manager" or "Manager"
- Wait a few minutes for permissions to propagate
- Try the test script: `python3 test-shared-drive.py`

**"Member not found" error?**
- The service account must be added at the Shared Drive level, not just folder level
- Go to Shared drives → Your drive → Manage members

