#!/usr/bin/env python3
"""
Test uploading a file to the shared folder using service account.
"""

import json
import sys
import requests
import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.backends import default_backend

SERVICE_ACCOUNT_KEY_FILE = "service-account-key.json"
FOLDER_ID = "1K5nbtMMmLjYFvGoHJUlQrZjncDA601Yj"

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

def test_upload(access_token, folder_id):
    """Test uploading a small file"""
    # Create a small test file
    test_content = b"This is a test file for Google Drive upload."
    filename = "test-upload.txt"
    
    # Create metadata
    metadata = {
        "name": filename,
        "parents": [folder_id]
    }
    
    # Create multipart upload
    from io import BytesIO
    import mimetypes
    
    boundary = "----WebKitFormBoundary7MA4YWxkTrZu0gW"
    
    body_parts = []
    
    # Metadata part
    body_parts.append(f"--{boundary}")
    body_parts.append("Content-Type: application/json")
    body_parts.append("")
    body_parts.append(json.dumps(metadata))
    
    # File part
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
    
    url = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart"
    
    print(f"📤 Uploading test file to folder {folder_id}...")
    response = requests.post(url, headers=headers, data=body)
    
    if response.status_code == 200:
        file_data = response.json()
        print(f"✅ Upload successful!")
        print(f"   File ID: {file_data.get('id')}")
        print(f"   File Name: {file_data.get('name')}")
        print(f"   Web View Link: {file_data.get('webViewLink', 'N/A')}")
        
        # Clean up - delete the test file
        delete_url = f"https://www.googleapis.com/drive/v3/files/{file_data.get('id')}"
        delete_response = requests.delete(delete_url, headers={"Authorization": f"Bearer {access_token}"})
        if delete_response.status_code in [200, 204]:
            print(f"🧹 Test file deleted")
        
        return True
    else:
        error_data = response.json() if response.content else {}
        error_msg = error_data.get('error', {}).get('message', response.text)
        print(f"❌ Upload failed: HTTP {response.status_code}")
        print(f"   Error: {error_msg}")
        
        if response.status_code == 403:
            print(f"\n💡 Service accounts CANNOT upload to personal Google Drive folders.")
            print(f"   This is a Google limitation. Solutions:")
            print(f"   1. Use a Google Workspace Shared Drive (recommended)")
            print(f"   2. Use OAuth with a regular user account instead of service account")
            print(f"   3. Use domain-wide delegation (requires Google Workspace admin)")
        
        return False

def main():
    print("=" * 60)
    print("Service Account Upload Test")
    print("=" * 60)
    
    service_account = load_service_account_key()
    print(f"Service Account: {service_account['client_email']}")
    print(f"Folder ID: {FOLDER_ID}\n")
    
    # Get access token
    print("🔐 Getting access token...")
    access_token = get_access_token(service_account)
    if not access_token:
        sys.exit(1)
    print("✅ Access token obtained\n")
    
    # Test upload
    if test_upload(access_token, FOLDER_ID):
        print("\n✅ SUCCESS! Service account can upload to the folder.")
        print("   The extension should work now.")
    else:
        print("\n❌ FAILED! Service account cannot upload to the folder.")
        print("   Check the error message above for details.")
    
    print("\n" + "=" * 60)

if __name__ == "__main__":
    main()

