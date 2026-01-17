#!/usr/bin/env python3
"""
Check Shared Drive permissions and verify service account access.
"""

import json
import sys
import requests
import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.backends import default_backend

SERVICE_ACCOUNT_KEY_FILE = "service-account-key.json"
SHARED_DRIVE_FOLDER_ID = "0AG_fnFFmchhYUk9PVA"
SERVICE_ACCOUNT_EMAIL = "egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com"

def load_service_account_key():
    with open(SERVICE_ACCOUNT_KEY_FILE, 'r') as f:
        return json.load(f)

def get_access_token(service_account):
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

def check_shared_drive_members(access_token, drive_id):
    """Check members of the Shared Drive"""
    url = f"https://www.googleapis.com/drive/v3/drives/{drive_id}/members"
    headers = {"Authorization": f"Bearer {access_token}"}
    
    response = requests.get(url, headers=headers)
    
    if response.status_code == 200:
        data = response.json()
        members = data.get('members', [])
        print(f"\n📋 Shared Drive Members ({len(members)} total):")
        print("-" * 60)
        
        service_account_found = False
        for member in members:
            email = member.get('emailAddress', 'N/A')
            role = member.get('role', 'N/A')
            display_name = member.get('displayName', 'N/A')
            
            is_service_account = email == SERVICE_ACCOUNT_EMAIL
            if is_service_account:
                service_account_found = True
                print(f"✅ {email}")
                print(f"   Role: {role}")
                print(f"   Display Name: {display_name}")
            else:
                print(f"   {email} ({role})")
        
        print("-" * 60)
        return service_account_found, members
    else:
        print(f"⚠️  Could not list members: HTTP {response.status_code}")
        print(f"   Response: {response.text}")
        return False, []

def get_drive_info(access_token, folder_id):
    """Get drive information"""
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}?fields=id,name,driveId,capabilities&supportsAllDrives=true"
    headers = {"Authorization": f"Bearer {access_token}"}
    
    response = requests.get(url, headers=headers)
    
    if response.status_code == 200:
        return response.json()
    else:
        print(f"❌ Error getting drive info: HTTP {response.status_code}")
        print(f"   Response: {response.text}")
        return None

def main():
    print("=" * 60)
    print("Shared Drive Permission Checker")
    print("=" * 60)
    
    service_account = load_service_account_key()
    print(f"Service Account: {service_account['client_email']}")
    print(f"Folder ID: {SHARED_DRIVE_FOLDER_ID}\n")
    
    # Get access token
    print("🔐 Getting access token...")
    access_token = get_access_token(service_account)
    if not access_token:
        sys.exit(1)
    print("✅ Access token obtained\n")
    
    # Get drive info
    print("📁 Getting drive information...")
    drive_info = get_drive_info(access_token, SHARED_DRIVE_FOLDER_ID)
    if not drive_info:
        sys.exit(1)
    
    drive_id = drive_info.get('driveId')
    print(f"✅ Drive ID: {drive_id}")
    print(f"   Folder Name: {drive_info.get('name')}\n")
    
    # Check members
    print("👥 Checking Shared Drive members...")
    has_access, members = check_shared_drive_members(access_token, drive_id)
    
    if not has_access:
        print(f"\n❌ Service account NOT found in Shared Drive members!")
        print(f"\n💡 To fix this:")
        print(f"   1. Go to: https://drive.google.com/drive/folders/{SHARED_DRIVE_FOLDER_ID}")
        print(f"   2. Click 'Manage members' or the share button")
        print(f"   3. Click 'Add members'")
        print(f"   4. Add: {SERVICE_ACCOUNT_EMAIL}")
        print(f"   5. Set role to 'Content Manager' or 'Manager'")
        print(f"   6. Click 'Send'")
    else:
        print(f"\n✅ Service account is a member of the Shared Drive!")
        print(f"   Uploads should work now.")
    
    print("\n" + "=" * 60)

if __name__ == "__main__":
    main()

