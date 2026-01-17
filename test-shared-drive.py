#!/usr/bin/env python3
"""
Test service account access to Google Workspace Shared Drive.
"""

import json
import sys
import requests
import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.backends import default_backend

SERVICE_ACCOUNT_KEY_FILE = "service-account-key.json"
SHARED_DRIVE_FOLDER_ID = "0AG_fnFFmchhYUk9PVA"

def load_service_account_key():
    """Load service account key from file"""
    with open(SERVICE_ACCOUNT_KEY_FILE, 'r') as f:
        return json.load(f)

def get_access_token(service_account):
    """Get access token using JWT"""
    import time
    
    now = int(time.time())
    expiry = now + 3600
    
    header = {"alg": "RS256", "typ": "JWT"}
    payload = {
        "iss": service_account["client_email"],
        "scope": "https://www.googleapis.com/auth/drive",
        "aud": service_account["token_uri"],
        "exp": expiry,
        "iat": now
    }
    
    private_key_pem = service_account["private_key"]
    private_key = serialization.load_pem_private_key(
        private_key_pem.encode(),
        password=None,
        backend=default_backend()
    )
    
    jwt_token = jwt.encode(payload, private_key, algorithm="RS256", headers=header)
    
    response = requests.post(
        service_account["token_uri"],
        data={
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
            "assertion": jwt_token
        }
    )
    
    if response.status_code == 200:
        return response.json().get("access_token")
    else:
        print(f"❌ Error getting token: {response.status_code} - {response.text}")
        return None

def test_shared_drive_access(access_token, folder_id):
    """Test access to Shared Drive folder"""
    # Check folder with supportsAllDrives
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}?fields=id,name,driveId,capabilities&supportsAllDrives=true"
    headers = {"Authorization": f"Bearer {access_token}"}
    
    print(f"📁 Testing access to Shared Drive folder: {folder_id}")
    response = requests.get(url, headers=headers)
    
    if response.status_code == 200:
        folder_data = response.json()
        print(f"✅ Folder accessible!")
        print(f"   Name: {folder_data.get('name')}")
        print(f"   ID: {folder_data.get('id')}")
        print(f"   Drive ID: {folder_data.get('driveId', 'N/A')}")
        return True, folder_data
    elif response.status_code == 404:
        print(f"❌ Folder not found")
        return False, None
    elif response.status_code == 403:
        error_data = response.json()
        error_msg = error_data.get('error', {}).get('message', 'Access denied')
        print(f"❌ Access denied: {error_msg}")
        print(f"\n💡 Make sure:")
        print(f"   1. The Shared Drive is shared with: {service_account['client_email']}")
        print(f"   2. The service account has 'Content Manager' or 'Manager' role")
        return False, None
    else:
        print(f"❌ Error: HTTP {response.status_code}")
        print(f"   Response: {response.text}")
        return False, None

def test_upload_to_shared_drive(access_token, folder_id):
    """Test uploading to Shared Drive"""
    # Create a small test file
    test_content = b"This is a test file for Google Workspace Shared Drive upload."
    filename = "test-shared-drive-upload.txt"
    
    # Create metadata
    metadata = {
        "name": filename,
        "parents": [folder_id]
    }
    
    # Create multipart upload
    from io import BytesIO
    
    boundary = "----WebKitFormBoundary7MA4YWxkTrZu0gW"
    
    body_parts = []
    body_parts.append(f"--{boundary}")
    body_parts.append("Content-Type: application/json")
    body_parts.append("")
    body_parts.append(json.dumps(metadata))
    
    body_parts.append(f"--{boundary}")
    body_parts.append(f"Content-Type: text/plain")
    body_parts.append("")
    body_parts.append(test_content.decode())
    
    body_parts.append(f"--{boundary}--")
    body = "\r\n".join(body_parts).encode()
    
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": f"multipart/related; boundary={boundary}"
    }
    
    url = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true"
    
    print(f"\n📤 Testing upload to Shared Drive...")
    response = requests.post(url, headers=headers, data=body)
    
    if response.status_code == 200:
        file_data = response.json()
        print(f"✅ Upload successful!")
        print(f"   File ID: {file_data.get('id')}")
        print(f"   File Name: {file_data.get('name')}")
        
        # Clean up - delete the test file
        delete_url = f"https://www.googleapis.com/drive/v3/files/{file_data.get('id')}?supportsAllDrives=true"
        delete_response = requests.delete(delete_url, headers={"Authorization": f"Bearer {access_token}"})
        if delete_response.status_code in [200, 204]:
            print(f"🧹 Test file deleted")
        
        return True
    else:
        error_data = response.json() if response.content else {}
        error_msg = error_data.get('error', {}).get('message', response.text)
        print(f"❌ Upload failed: HTTP {response.status_code}")
        print(f"   Error: {error_msg}")
        return False

def main():
    print("=" * 60)
    print("Shared Drive Access Test")
    print("=" * 60)
    
    service_account = load_service_account_key()
    print(f"Service Account: {service_account['client_email']}")
    print(f"Shared Drive Folder ID: {SHARED_DRIVE_FOLDER_ID}\n")
    
    # Get access token
    print("🔐 Getting access token...")
    access_token = get_access_token(service_account)
    if not access_token:
        sys.exit(1)
    print("✅ Access token obtained\n")
    
    # Test folder access
    success, folder_data = test_shared_drive_access(access_token, SHARED_DRIVE_FOLDER_ID)
    
    if success:
        # Test upload
        if test_upload_to_shared_drive(access_token, SHARED_DRIVE_FOLDER_ID):
            print("\n✅ SUCCESS! Service account can upload to Shared Drive!")
            print("   Update your extension with this folder ID:")
            print(f"   {SHARED_DRIVE_FOLDER_ID}")
        else:
            print("\n⚠️  Folder accessible but upload failed.")
            print("   Check service account permissions on the Shared Drive.")
    else:
        print("\n❌ FAILED! Service account cannot access Shared Drive.")
        print("   Make sure the Shared Drive is shared with the service account.")
    
    print("\n" + "=" * 60)

if __name__ == "__main__":
    main()

