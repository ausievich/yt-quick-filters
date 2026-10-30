import {
  Filter,
  StorageData,
  BoardInfo,
  ColorTheme,
  DaysInStatusSettings,
  SharedDocument,
} from '../types';

const KEY_PREFIX = 'ytQuickFilters_';
const DEFAULT_FILTERS: Filter[] = [{ label: 'My Tasks', query: 'Assignee: me' }];

export const DEFAULT_THRESHOLD_YELLOW = 14;
export const DEFAULT_THRESHOLD_RED = 60;
export const DEFAULT_COLOR_THEME: ColorTheme = 'ring';
export const DEFAULT_ALLOW_MULTIPLE_FILTERS = false;
export const ALLOW_MULTIPLE_FILTERS_KEY = 'ytqf_allowMultipleFilters';
export const SHARED_FILTERS_ENABLED_KEY = 'ytqf_sharedFiltersEnabled';
export const DEFAULT_SHARED_FILTERS_ENABLED = false;
export const SHARED_BACKEND_URL_KEY = 'ytqf_sharedBackendUrl';
// Filled in once the backend is deployed. Until then the URL is set in the popup.
export const DEFAULT_SHARED_BACKEND_URL = '';
const SHARED_CACHE_PREFIX = 'ytqf_sharedCache_';

export class StorageService {
  private static instance: StorageService;

  public static getInstance(): StorageService {
    if (!StorageService.instance) {
      StorageService.instance = new StorageService();
    }
    return StorageService.instance;
  }

  private getBoardId(): string {
    const match = location.pathname.match(/\/agiles\/([^/]+)/);
    return match ? match[1] : 'default';
  }

  public getBoardInfo(): BoardInfo {
    const id = this.getBoardId();
    return {
      id,
      storageKey: KEY_PREFIX + id,
    };
  }

  public async getFilters(): Promise<Filter[]> {
    const { storageKey } = this.getBoardInfo();
    return new Promise((resolve) => {
      chrome.storage.sync.get(storageKey, (data: StorageData) => {
        resolve(data[storageKey] || DEFAULT_FILTERS.map((filter) => ({ ...filter })));
      });
    });
  }

  public async saveFilters(filters: Filter[]): Promise<void> {
    const { storageKey } = this.getBoardInfo();
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [storageKey]: filters }, resolve);
    });
  }

  public async getDaysInStatusEnabled(): Promise<boolean> {
    const { storageKey } = this.getBoardInfo();
    const daysInStatusKey = storageKey + '_daysInStatus';
    return new Promise((resolve) => {
      chrome.storage.sync.get(daysInStatusKey, (data) => {
        resolve(data[daysInStatusKey] || false);
      });
    });
  }

  public async setDaysInStatusEnabled(enabled: boolean): Promise<void> {
    const { storageKey } = this.getBoardInfo();
    const daysInStatusKey = storageKey + '_daysInStatus';
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [daysInStatusKey]: enabled }, resolve);
    });
  }

  public async addFilter(filter: Filter): Promise<void> {
    const filters = await this.getFilters();
    filters.push(filter);
    await this.saveFilters(filters);
  }

  public async updateFilter(index: number, filter: Filter): Promise<void> {
    const filters = await this.getFilters();
    if (index >= 0 && index < filters.length) {
      filters[index] = filter;
      await this.saveFilters(filters);
    }
  }

  public async deleteFilter(index: number): Promise<void> {
    const filters = await this.getFilters();
    if (index >= 0 && index < filters.length) {
      filters.splice(index, 1);
      await this.saveFilters(filters);
    }
  }

  public async moveFilter(from: number, to: number): Promise<void> {
    const filters = await this.getFilters();
    if (from >= 0 && from < filters.length && to >= 0 && to < filters.length) {
      filters.splice(to, 0, ...filters.splice(from, 1));
      await this.saveFilters(filters);
    }
  }

  public async duplicateFilter(index: number): Promise<void> {
    const filters = await this.getFilters();
    if (index >= 0 && index < filters.length) {
      const originalFilter = filters[index];
      const uniqueLabel = this.generateUniqueLabel(originalFilter.label, filters);
      const newFilter: Filter = {
        label: uniqueLabel,
        query: originalFilter.query,
      };
      filters.splice(index + 1, 0, newFilter);
      await this.saveFilters(filters);
    }
  }

  private generateUniqueLabel(base: string, filters: Filter[]): string {
    let name = base + ' (copy)';
    let n = 2;
    const labels = new Set(filters.map((f) => f.label));

    while (labels.has(name)) {
      name = base + ' (copy ' + n + ')';
      n++;
    }
    return name;
  }

  // Days In Status settings (global, not board-specific)
  public async getColorTheme(): Promise<ColorTheme> {
    return this.getStorageValue('ytqf_colorTheme', DEFAULT_COLOR_THEME);
  }

  public async setColorTheme(theme: ColorTheme): Promise<void> {
    return this.setStorageValue('ytqf_colorTheme', theme);
  }

  public async getAllowMultipleFilters(): Promise<boolean> {
    return this.getStorageValue(ALLOW_MULTIPLE_FILTERS_KEY, DEFAULT_ALLOW_MULTIPLE_FILTERS);
  }

  public async setAllowMultipleFilters(enabled: boolean): Promise<void> {
    return this.setStorageValue(ALLOW_MULTIPLE_FILTERS_KEY, enabled);
  }

  public async getSharedFiltersEnabled(): Promise<boolean> {
    return this.getStorageValue(SHARED_FILTERS_ENABLED_KEY, DEFAULT_SHARED_FILTERS_ENABLED);
  }

  public async setSharedFiltersEnabled(enabled: boolean): Promise<void> {
    return this.setStorageValue(SHARED_FILTERS_ENABLED_KEY, enabled);
  }

  public async getSharedBackendUrl(): Promise<string> {
    return this.getStorageValue(SHARED_BACKEND_URL_KEY, DEFAULT_SHARED_BACKEND_URL);
  }

  public async setSharedBackendUrl(url: string): Promise<void> {
    return this.setStorageValue(SHARED_BACKEND_URL_KEY, url);
  }

  // Last shared filters received from the backend, shown when it cannot be reached.
  // Kept in local storage: it is a per-device copy and is not worth syncing.
  public async getSharedCache(cacheKey: string): Promise<SharedDocument | null> {
    const key = SHARED_CACHE_PREFIX + cacheKey;
    const data = await chrome.storage.local.get(key);
    return (data[key] as SharedDocument | undefined) ?? null;
  }

  public async setSharedCache(cacheKey: string, document: SharedDocument): Promise<void> {
    await chrome.storage.local.set({ [SHARED_CACHE_PREFIX + cacheKey]: document });
  }

  public async getHideCreatedTag(): Promise<boolean> {
    return new Promise((resolve) => {
      chrome.storage.sync.get('ytqf_hideCreatedTag', (data) => {
        resolve(data.ytqf_hideCreatedTag || false);
      });
    });
  }

  public async setHideCreatedTag(hide: boolean): Promise<void> {
    return new Promise((resolve) => {
      chrome.storage.sync.set({ ytqf_hideCreatedTag: hide }, resolve);
    });
  }

  // Generic helper for getting storage values
  private async getStorageValue<T>(key: string, defaultValue: T): Promise<T> {
    return new Promise((resolve) => {
      chrome.storage.sync.get(key, (data) => {
        resolve(data[key] !== undefined ? data[key] : defaultValue);
      });
    });
  }

  // Generic helper for setting storage values
  private async setStorageValue<T>(key: string, value: T): Promise<void> {
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [key]: value }, resolve);
    });
  }

  public async getDaysInStatusThresholdYellow(): Promise<number> {
    return this.getStorageValue('ytqf_thresholdYellow', DEFAULT_THRESHOLD_YELLOW);
  }

  public async setDaysInStatusThresholdYellow(threshold: number): Promise<void> {
    return this.setStorageValue('ytqf_thresholdYellow', threshold);
  }

  public async getDaysInStatusThresholdRed(): Promise<number> {
    return this.getStorageValue('ytqf_thresholdRed', DEFAULT_THRESHOLD_RED);
  }

  public async setDaysInStatusThresholdRed(threshold: number): Promise<void> {
    return this.setStorageValue('ytqf_thresholdRed', threshold);
  }

  public async getShowDaysInStatusButton(): Promise<boolean> {
    return this.getStorageValue('ytqf_showDaysInStatusButton', false);
  }

  public async setShowDaysInStatusButton(show: boolean): Promise<void> {
    return this.setStorageValue('ytqf_showDaysInStatusButton', show);
  }

  public async getCreatedTagColored(): Promise<boolean> {
    return this.getStorageValue('ytqf_createdTagColored', false);
  }

  public async setCreatedTagColored(enabled: boolean): Promise<void> {
    return this.setStorageValue('ytqf_createdTagColored', enabled);
  }

  public async getDaysInStatusSettings(): Promise<DaysInStatusSettings> {
    return new Promise((resolve) => {
      chrome.storage.sync.get(
        [
          'ytqf_showDaysInStatusButton',
          'ytqf_hideCreatedTag',
          'ytqf_thresholdYellow',
          'ytqf_thresholdRed',
          'ytqf_createdTagColored',
        ],
        (data) => {
          resolve({
            showDaysInStatusButton: data.ytqf_showDaysInStatusButton ?? false,
            hideCreated: data.ytqf_hideCreatedTag ?? false,
            thresholdYellow: data.ytqf_thresholdYellow ?? DEFAULT_THRESHOLD_YELLOW,
            thresholdRed: data.ytqf_thresholdRed ?? DEFAULT_THRESHOLD_RED,
            createdTagColored: data.ytqf_createdTagColored ?? false,
          });
        },
      );
    });
  }
}
