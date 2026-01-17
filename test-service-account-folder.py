#!/usr/bin/env python3
"""
Test service account access to Google Drive folder using the service account key.
"""

import json
import sys
import requests
from datetime import datetime, timedelta
import base64
import hashlib
import hmac

SERVICE_ACCOUNT_KEY_FILE = "service-account-key.json"
FOLDER_ID = "1K5nbtMMmLjYFvGoHJUlQrZjncDA601Yj"

def load_service_account_key():
    """Load service account key from file"""
    try:
        with open(SERVICE_ACCOUNT_KEY_FILE, 'r') as f:
            return json.load(f)
    except FileNotFoundError:
        print(f"❌ Service account key file not found: {SERVICE_ACCOUNT_KEY_FILE}")
        sys.exit(1)
    except json.JSONDecodeError as e:
        print(f"❌ Error parsing service account key: {e}")
        sys.exit(1)

def generate_jwt(service_account):
    """Generate JWT for service account authentication"""
    import time
    
    now = int(time.time())
    expiry = now + 3600  # 1 hour
    
    header = {
        "alg": "RS256",
        "typ": "JWT"
    }
    
    payload = {
        "iss": service_account["client_email"],
        "scope": "https://www.googleapis.com/auth/drive",
        "aud": service_account["token_uri"],
        "exp": expiry,
        "iat": now
    }
    
    # For simplicity, we'll use a library if available, otherwise show instructions
    try:
        import jwt
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.backends import default_backend
        
        # Load private key
        private_key_pem = service_account["private_key"]
        private_key = serialization.load_pem_private_key(
            private_key_pem.encode(),
            password=None,
            backend=default_backend()
        )
        
        # Generate JWT
        token = jwt.encode(payload, private_key, algorithm="RS256", headers=header)
        return token
    except ImportError:
        print("❌ Required libraries not installed.")
        print("   Install with: pip install pyjwt cryptography")
        sys.exit(1)

def exchange_jwt_for_token(jwt_token, token_uri):
    """Exchange JWT for access token"""
    response = requests.post(
        token_uri,
        data={
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
            "assertion": jwt_token
        }
    )
    
    if response.status_code == 200:
        data = response.json()
        return data.get("access_token")
    else:
        print(f"❌ Error exchanging JWT for token: HTTP {response.status_code}")
        print(f"   Response: {response.text}")
        return None

def test_folder_access(access_token, folder_id):
    """Test if service account can access the folder"""
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}?fields=id,name,capabilities"
    headers = {"Authorization": f"Bearer {access_token}"}
    
    response = requests.get(url, headers=headers)
    
    if response.status_code == 200:
        folder_data = response.json()
        print(f"✅ Folder accessible!")
        print(f"   Name: {folder_data.get('name')}")
        print(f"   ID: {folder_data.get('id')}")
        return True
    elif response.status_code == 404:
        print(f"❌ Folder not found")
        print(f"   The folder ID might be incorrect, or the folder doesn't exist.")
        return False
    elif response.status_code == 403:
        error_data = response.json()
        error_msg = error_data.get('error', {}).get('message', 'Access denied')
        print(f"❌ Access denied: {error_msg}")
        print(f"\n💡 Solution:")
        print(f"   1. Go to: https://drive.google.com/drive/folders/{folder_id}")
        print(f"   2. Right-click the folder → Share")
        print(f"   3. Add: {service_account['client_email']}")
        print(f"   4. Set permission to 'Editor' (not 'Viewer')")
        print(f"   5. Click 'Send'")
        return False
    else:
        print(f"❌ Error: HTTP {response.status_code}")
        print(f"   Response: {response.text}")
        return False

def list_permissions(access_token, folder_id):
    """List permissions on the folder"""
    url = f"https://www.googleapis.com/drive/v3/files/{folder_id}/permissions"
    headers = {"Authorization": f"Bearer {access_token}"}
    
    response = requests.get(url, headers=headers)
    
    if response.status_code == 200:
        data = response.json()
        permissions = data.get('permissions', [])
        print(f"\n📋 Permissions on folder ({len(permissions)} total):")
        for perm in permissions:
            email = perm.get('emailAddress', 'N/A')
            role = perm.get('role', 'N/A')
            print(f"   - {email}: {role}")
        return permissions
    else:
        print(f"⚠️  Could not list permissions: HTTP {response.status_code}")
        return []

def main():
    print("=" * 60)
    print("Service Account Folder Access Test")
    print("=" * 60)
    
    # Load service account
    print("📝 Loading service account key...")
    service_account = load_service_account_key()
    print(f"   Service Account: {service_account['client_email']}")
    print(f"   Project: {service_account['project_id']}")
    
    # Generate JWT
    print("\n🔐 Generating JWT token...")
    jwt_token = generate_jwt(service_account)
    
    # Exchange for access token
    print("🔄 Exchanging JWT for access token...")
    access_token = exchange_jwt_for_token(jwt_token, service_account['token_uri'])
    
    if not access_token:
        sys.exit(1)
    
    print("✅ Access token obtained")
    
    # Test folder access
    print(f"\n📁 Testing access to folder: {FOLDER_ID}")
    if test_folder_access(access_token, FOLDER_ID):
        # List permissions
        list_permissions(access_token, FOLDER_ID)
        print("\n✅ SUCCESS! Service account can access the folder.")
        print("   Uploads should work now.")
    else:
        print("\n❌ FAILED! Service account cannot access the folder.")
        print("   Please share the folder with the service account email.")
    
    print("\n" + "=" * 60)

if __name__ == "__main__":
    try:
        import requests
    except ImportError:
        print("❌ Error: 'requests' library not found.")
        print("   Install it with: pip install requests")
        sys.exit(1)
    
    try:
        import jwt
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.backends import default_backend
    except ImportError:
        print("❌ Error: Required libraries not found.")
        print("   Install with: pip install pyjwt cryptography")
        sys.exit(1)
    
    main()

