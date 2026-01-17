#!/usr/bin/env python3
"""
Setup OAuth2 credentials for Google Drive using gcloud CLI and Python
This is more reliable than the shell script for OAuth client creation
"""

import subprocess
import json
import sys
import os
import re

def run_command(cmd, check=True):
    """Run a shell command and return output"""
    try:
        result = subprocess.run(cmd, shell=True, capture_output=True, text=True, check=check)
        return result.stdout.strip()
    except subprocess.CalledProcessError as e:
        print(f"Error running command: {cmd}")
        print(f"Error: {e.stderr}")
        return None

def check_gcloud():
    """Check if gcloud is installed and logged in"""
    if not run_command("which gcloud", check=False):
        print("❌ Error: gcloud CLI is not installed")
        print("Install it from: https://cloud.google.com/sdk/docs/install")
        sys.exit(1)
    
    # Check if logged in
    accounts = run_command("gcloud auth list --filter=status:ACTIVE --format='value(account)'", check=False)
    if not accounts:
        print("⚠️  Not logged in to gcloud. Logging in...")
        subprocess.run(["gcloud", "auth", "login"], check=True)

def setup_project():
    """Get or create project"""
    project_id = input("Enter project ID (or press Enter to create new): ").strip()
    
    if not project_id:
        project_name = input("Enter project name: ").strip()
        if not project_name:
            project_name = "EGX PDF Downloader"
        
        # Generate project ID from name
        project_id = re.sub(r'[^a-z0-9-]', '-', project_name.lower())
        project_id = re.sub(r'-+', '-', project_id).strip('-')
        
        print(f"Creating project: {project_id}")
        run_command(f"gcloud projects create {project_id} --name='{project_name}'", check=False)
    
    # Set project
    run_command(f"gcloud config set project {project_id}", check=True)
    print(f"✅ Using project: {project_id}")
    return project_id

def enable_drive_api(project_id):
    """Enable Google Drive API"""
    print("🔌 Enabling Google Drive API...")
    run_command(f"gcloud services enable drive.googleapis.com --project={project_id}", check=True)
    print("✅ Google Drive API enabled")

def create_oauth_client(project_id, app_name):
    """Create OAuth2 client using gcloud"""
    print("🔑 Creating OAuth2 Client ID...")
    
    # Try using gcloud to create OAuth client
    # Note: gcloud doesn't have direct command for OAuth clients, so we'll use the API
    
    access_token = run_command("gcloud auth print-access-token", check=True)
    
    # Use Google Cloud API to create OAuth client
    # This requires the project to have the API enabled
    print("Creating OAuth2 client via Google Cloud API...")
    
    # For Chrome extensions, we need to use the IAM API or create via console
    # The easiest way is to use the REST API
    
    client_data = {
        "displayName": f"{app_name} Extension",
        "type": "CHROME_APP"
    }
    
    # Try to create via API
    curl_cmd = f'''curl -s -X POST \\
        "https://iamcredentials.googleapis.com/v1/projects/{project_id}/serviceAccounts" \\
        -H "Authorization: Bearer {access_token}" \\
        -H "Content-Type: application/json"'''
    
    # Actually, OAuth clients are created via the Cloud Console API
    # Let's provide instructions instead
    print("")
    print("⚠️  OAuth client creation via CLI is limited.")
    print("Please use one of these methods:")
    print("")
    print("Method 1: Use Google Cloud Console (Recommended)")
    print(f"  1. Go to: https://console.cloud.google.com/apis/credentials?project={project_id}")
    print("  2. Click '+ CREATE CREDENTIALS' → 'OAuth client ID'")
    print("  3. Application type: 'Chrome App'")
    print(f"  4. Name: '{app_name} Extension'")
    print("  5. Copy the Client ID")
    print("")
    print("Method 2: Use the setup script with manual entry")
    print("")
    
    client_id = input("Enter the OAuth Client ID (from Console or press Enter to skip): ").strip()
    
    return client_id

def update_manifest(client_id):
    """Update manifest.json with Client ID"""
    manifest_file = "manifest.json"
    
    if not os.path.exists(manifest_file):
        print(f"⚠️  {manifest_file} not found")
        return False
    
    with open(manifest_file, 'r') as f:
        content = f.read()
    
    # Check if oauth2 section exists
    if '"oauth2"' in content:
        # Replace existing client_id
        pattern = r'"client_id":\s*"[^"]*\.apps\.googleusercontent\.com"'
        replacement = f'"client_id": "{client_id}"'
        content = re.sub(pattern, replacement, content)
    else:
        # Add oauth2 section before icons
        oauth_section = f'''  "oauth2": {{
    "client_id": "{client_id}",
    "scopes": [
      "https://www.googleapis.com/auth/drive.file"
    ]
  }},
'''
        # Insert before icons
        content = re.sub(r'(\s+)"icons":', oauth_section + r'\1"icons":', content)
    
    with open(manifest_file, 'w') as f:
        f.write(content)
    
    print(f"✅ {manifest_file} updated with Client ID")
    return True

def main():
    print("🔧 Setting up OAuth2 credentials for Google Drive using gcloud CLI")
    print("")
    
    check_gcloud()
    project_id = setup_project()
    enable_drive_api(project_id)
    
    app_name = input("Enter application name [EGX PDF Downloader]: ").strip() or "EGX PDF Downloader"
    user_email = input("Enter your email: ").strip()
    
    client_id = create_oauth_client(project_id, app_name)
    
    if client_id:
        update_manifest(client_id)
        print("")
        print("✅ Setup complete!")
        print("")
        print("Next steps:")
        print("1. Reload your Chrome extension")
        print("2. Try 'Authenticate with Google' again")
    else:
        print("")
        print("⚠️  Client ID not provided. Please:")
        print("1. Create OAuth client in Google Cloud Console")
        print("2. Update manifest.json manually with the Client ID")

if __name__ == "__main__":
    main()


