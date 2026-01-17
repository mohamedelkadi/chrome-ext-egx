// Configuration management for EGX PDF Downloader

const DEFAULT_CONFIG = {
  apiBaseUrl: 'http://localhost:8001', // API base URL (e.g., http://localhost:8001)
  apiKey: '', // Optional API key for authentication
  driveFolderId: '0AG_fnFFmchhYUk9PVA', // Google Workspace Shared Drive folder ID
  driveFolderName: 'EGX PDFs', // Folder name (not used when folderId is set)
  autoUpload: true,
  downloadDelay: 3000, // milliseconds between downloads
  uploadRetryAttempts: 3,
  uploadRetryDelay: 5000, // milliseconds between retries
  fetchStatus: 'pending' // Filter status when fetching URLs (optional: 'pending', 'completed', etc.)
};

class ConfigManager {
  constructor() {
    this.config = null;
  }

  async load() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['egxConfig'], (result) => {
        if (result.egxConfig) {
          this.config = { ...DEFAULT_CONFIG, ...result.egxConfig };
        } else {
          this.config = { ...DEFAULT_CONFIG };
          this.save();
        }
        resolve(this.config);
      });
    });
  }

  async save() {
    return new Promise((resolve) => {
      chrome.storage.local.set({ egxConfig: this.config }, () => {
        resolve();
      });
    });
  }

  get(key) {
    return this.config ? this.config[key] : DEFAULT_CONFIG[key];
  }

  async set(key, value) {
    if (!this.config) {
      await this.load();
    }
    this.config[key] = value;
    await this.save();
  }

  async update(updates) {
    if (!this.config) {
      await this.load();
    }
    this.config = { ...this.config, ...updates };
    await this.save();
  }

  async reset() {
    this.config = { ...DEFAULT_CONFIG };
    await this.save();
  }
}

// Export singleton instance
const configManager = new ConfigManager();

// Initialize on load
configManager.load();

