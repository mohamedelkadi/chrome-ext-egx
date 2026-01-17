#!/usr/bin/env python3
"""
Create a Google Drive folder and share it with the service account.
Uses the user's Google credentials (via gcloud) to create the folder.
"""

import subprocess
import json
import sys
import os

# Service account email from the key file
SERVICE_ACCOUNT_EMAIL = "egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com"
FOLDER_NAME = "EGX PDFs"

def get_access_token():
    """Get access token using gcloud with Drive scope"""
    try:
        # Try to get token with Drive scope
        result = subprocess.run(
            ['gcloud', 'auth', 'print-access-token', '--scopes=https://www.googleapis.com/auth/drive'],
            capture_output=True,
            text=True,
            check=True
        )
        return result.stdout.strip()
    except subprocess.CalledProcessError:
        # Fallback to regular token
        try:
            result = subprocess.run(
                ['gcloud', 'auth', 'print-access-token'],
                capture_output=True,
                text=True,
                check=True
            )
            return result.stdout.strip()
        except subprocess.CalledProcessError as e:
            print(f"Error getting access token: {e}")
            print("\n💡 Try running: gcloud auth application-default login")
            sys.exit(1)

def create_folder(access_token, folder_name):
    """Create a folder in Google Drive"""
    import requests
    
    url = "https://www.googleapis.com/drive/v3/files"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }
    
    metadata = {
        "name": folder_name,
        "mimeType": "application/vnd.google-apps.folder"
    }
    
    response = requests.post(url, headers=headers, json=metadata)
    
    if response.status_code == 200:
        folder_data = response.json()
        folder_id = folder_data.get("id")
        print(f"✅ Folder created: {folder_name}")
        print(f"   Folder ID: {folder_id}")
        print(f"   URL: https://drive.google.com/drive/folders/{folder_id}")
        return folder_id
    else:
        print(f"❌ Error creating folder: {response.status_code}")
        print(f"   Response: {response.text}")
        sys.exit(1)

def share_folder(access_token, folder_id, service_account_email):
    """Share folder with service account"""
    import requests
    
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}/permissions"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }
    
    permission = {
        "type": "user",
        "role": "writer",
        "emailAddress": service_account_email
    }
    
    response = requests.post(url, headers=headers, json=permission)
    
    if response.status_code == 200:
        print(f"✅ Folder shared with service account: {service_account_email}")
        return True
    else:
        print(f"❌ Error sharing folder: {response.status_code}")
        print(f"   Response: {response.text}")
        # Try to continue anyway - folder might already be shared
        return False

def main():
    print("🚀 Creating Google Drive folder and sharing with service account...")
    print(f"   Folder name: {FOLDER_NAME}")
    print(f"   Service account: {SERVICE_ACCOUNT_EMAIL}")
    print()
    
    # Get access token
    print("📝 Getting access token...")
    access_token = get_access_token()
    
    # Create folder
    print("📁 Creating folder...")
    folder_id = create_folder(access_token, FOLDER_NAME)
    
    # Share with service account
    print("🔗 Sharing folder with service account...")
    share_folder(access_token, folder_id, SERVICE_ACCOUNT_EMAIL)
    
    print()
    print("=" * 60)
    print("✅ Setup complete!")
    print("=" * 60)
    print(f"Folder ID: {folder_id}")
    print(f"Folder URL: https://drive.google.com/drive/folders/{folder_id}")
    print()
    print("📋 Update your extension configuration with:")
    print(f"   driveFolderId: {folder_id}")
    print()

if __name__ == "__main__":
    try:
        import requests
    except ImportError:
        print("❌ Error: 'requests' library not found.")
        print("   Install it with: pip install requests")
        sys.exit(1)
    
    main()

