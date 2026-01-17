#!/usr/bin/env python3
"""
Check and fix Google Drive folder permissions for service account.
"""

import subprocess
import json
import sys
import requests

SERVICE_ACCOUNT_EMAIL = "egx-chrome-extension@stockastic-458118.iam.gserviceaccount.com"
FOLDER_ID = "1K5nbtMMmLjYFvGoHJUlQrZjncDA601Yj"

def get_access_token():
    """Get access token using gcloud with Drive scope"""
    try:
        # Try with Drive scope first
        result = subprocess.run(
            ['gcloud', 'auth', 'print-access-token', '--scopes=https://www.googleapis.com/auth/drive'],
            capture_output=True,
            text=True,
            check=True
        )
        token = result.stdout.strip()
        if token:
            return token
    except subprocess.CalledProcessError:
        pass
    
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
        print(f"❌ Error getting access token: {e}")
        print("   Please run: gcloud auth login")
        print("   Then run: gcloud auth application-default login --scopes=https://www.googleapis.com/auth/drive")
        sys.exit(1)

def check_folder(access_token, folder_id):
    """Check if folder exists and get its info"""
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}?fields=id,name,capabilities"
    headers = {"Authorization": f"Bearer {access_token}"}
    
    response = requests.get(url, headers=headers)
    
    if response.status_code == 200:
        folder_data = response.json()
        print(f"✅ Folder found: {folder_data.get('name')} ({folder_data.get('id')})")
        return folder_data
    elif response.status_code == 404:
        print(f"❌ Folder not found: {folder_id}")
        return None
    elif response.status_code == 403:
        print(f"⚠️  Access denied to folder. You may not have permission to view this folder.")
        return None
    else:
        print(f"❌ Error checking folder: HTTP {response.status_code}")
        print(f"   Response: {response.text}")
        return None

def list_permissions(access_token, folder_id):
    """List all permissions on the folder"""
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}/permissions"
    headers = {"Authorization": f"Bearer {access_token}"}
    
    response = requests.get(url, headers=headers)
    
    if response.status_code == 200:
        data = response.json()
        permissions = data.get('permissions', [])
        print(f"\n📋 Current permissions ({len(permissions)} total):")
        print("-" * 60)
        
        service_account_found = False
        for perm in permissions:
            email = perm.get('emailAddress', 'N/A')
            role = perm.get('role', 'N/A')
            perm_type = perm.get('type', 'N/A')
            display_name = perm.get('displayName', 'N/A')
            
            is_service_account = email == SERVICE_ACCOUNT_EMAIL
            if is_service_account:
                service_account_found = True
                print(f"✅ {email}")
                print(f"   Role: {role}")
                print(f"   Type: {perm_type}")
                print(f"   Display Name: {display_name}")
            else:
                print(f"   {email} ({role})")
        
        print("-" * 60)
        return permissions, service_account_found
    else:
        print(f"❌ Error listing permissions: HTTP {response.status_code}")
        print(f"   Response: {response.text}")
        return [], False

def add_permission(access_token, folder_id, email, role='writer'):
    """Add permission to folder"""
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}/permissions"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }
    
    permission = {
        "type": "user",
        "role": role,
        "emailAddress": email
    }
    
    response = requests.post(url, headers=headers, json=permission)
    
    if response.status_code == 200:
        perm_data = response.json()
        print(f"✅ Permission added successfully!")
        print(f"   Permission ID: {perm_data.get('id')}")
        return True
    else:
        error_data = response.json() if response.content else {}
        error_msg = error_data.get('error', {}).get('message', response.text)
        print(f"❌ Error adding permission: HTTP {response.status_code}")
        print(f"   {error_msg}")
        return False

def test_service_account_access(access_token, folder_id):
    """Test if service account can access the folder"""
    # Try to get folder info using service account token
    # This would require service account credentials, so we'll just check permissions
    print("\n🔍 Testing service account access...")
    print("   (This requires the folder to be shared with the service account)")
    
    # We can't directly test with service account token here,
    # but we can verify the permission exists
    return True

def main():
    print("=" * 60)
    print("Google Drive Folder Permission Checker")
    print("=" * 60)
    print(f"Folder ID: {FOLDER_ID}")
    print(f"Service Account: {SERVICE_ACCOUNT_EMAIL}")
    print()
    
    # Get access token
    print("📝 Getting access token...")
    access_token = get_access_token()
    
    # Check folder
    print(f"📁 Checking folder...")
    folder_data = check_folder(access_token, FOLDER_ID)
    if not folder_data:
        sys.exit(1)
    
    # List permissions
    print(f"🔐 Checking permissions...")
    permissions, service_account_found = list_permissions(access_token, FOLDER_ID)
    
    # Check if service account has access
    if not service_account_found:
        print(f"\n⚠️  Service account NOT found in permissions!")
        print(f"   Adding permission for: {SERVICE_ACCOUNT_EMAIL}")
        
        if add_permission(access_token, FOLDER_ID, SERVICE_ACCOUNT_EMAIL, role='writer'):
            print(f"\n✅ Permission added! The service account should now have access.")
        else:
            print(f"\n❌ Failed to add permission. You may need to add it manually:")
            print(f"   1. Go to: https://drive.google.com/drive/folders/{FOLDER_ID}")
            print(f"   2. Right-click → Share")
            print(f"   3. Add: {SERVICE_ACCOUNT_EMAIL}")
            print(f"   4. Set permission to 'Editor'")
    else:
        print(f"\n✅ Service account has access!")
        print(f"   The folder should be accessible for uploads.")
    
    print("\n" + "=" * 60)
    print("Done!")
    print("=" * 60)

if __name__ == "__main__":
    try:
        import requests
    except ImportError:
        print("❌ Error: 'requests' library not found.")
        print("   Install it with: pip install requests")
        sys.exit(1)
    
    main()

