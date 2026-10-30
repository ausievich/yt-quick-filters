// Type definitions for YT Quick Filters

export interface Filter {
  label: string;
  query: string;
}

/** A filter shared through the backend. Array order is the display order. */
export interface SharedFilter extends Filter {
  id: string;
  createdBy: string;
  updatedBy: string;
  updatedAt: number; // epoch milliseconds
}

/** A shared filter as sent to the backend: `id` is absent for new filters. */
export interface SharedFilterInput extends Filter {
  id?: string;
}

export interface SharedDocument {
  filters: SharedFilter[];
  version: number;
}

export type FilterScope = 'personal' | 'shared';

export interface StorageData {
  [key: string]: Filter[];
}

export interface BoardInfo {
  id: string;
  storageKey: string;
}

export interface ContextMenuProps {
  x: number;
  y: number;
  item: Filter;
  index: number;
  scope: FilterScope;
  // Shared filters can be changed only by users who can edit the board.
  canEditShared: boolean;
  // Shared filters are turned on and configured.
  sharedEnabled: boolean;
  onEdit: (item: Filter, index: number) => void;
  onDuplicate: (item: Filter, index: number) => void;
  onMakeShared: (item: Filter, index: number) => void;
  onMakePersonal: (item: Filter, index: number) => void;
  onDelete: (index: number) => void;
  onClose: () => void;
}

export interface ModalProps {
  isOpen: boolean;
  isEdit: boolean;
  initialName?: string;
  initialQuery?: string;
  index?: number;
  // The scope of the filter being edited, or the scope a new filter starts in.
  scope: FilterScope;
  // Offer the Personal / Shared switch (new filters only).
  sharedAvailable: boolean;
  onClose: () => void;
  onSave: (name: string, query: string, scope: FilterScope, index?: number) => void;
}

export interface FilterBarProps {
  filters: Filter[];
  activeFilterIndices: Set<number>;
  sharedFilters: SharedFilter[];
  activeSharedIndices: Set<number>;
  // Shared filters shown from the local cache because the backend could not be reached.
  sharedUnsynced: boolean;
  onFilterClick: (query: string) => void;
  onAddFilter: () => void;
  onContextMenu: (e: React.MouseEvent, item: Filter, index: number) => void;
  onSharedContextMenu: (e: React.MouseEvent, item: SharedFilter, index: number) => void;
  onReorder: (from: number, to: number) => void;
}

export interface IssueInfo {
  id: string;
  created: number;
  updated: number;
  state?: {
    name: string;
    id: string;
  };
}

export interface DaysInStatusInfo {
  issueId: string;
  created: number;
  updated: number;
}

export type ColorTheme =
  | 'ring'
  | 'graphite'
  | 'pine'
  | 'ocean'
  | 'violet'
  | 'forest'
  | 'sunset'
  | 'rose'
  | 'harbor'
  | 'arctic'
  | 'indigo'
  | 'mint'
  | 'amber'
  | 'terracotta'
  | 'raspberry'
  | 'slate'
  | 'cocoa'
  | 'nord'
  | 'dracula'
  | 'teal-peach'
  | 'tokyo-night'
  | 'midnight-ember'
  | 'gruvbox-dark'
  | 'deep-sea'
  | 'latte'
  | 'paper'
  | 'mint-cream'
  | 'violet-classic';

export interface DaysInStatusSettings {
  showDaysInStatusButton: boolean;
  hideCreated: boolean;
  thresholdYellow: number;
  thresholdRed: number;
  createdTagColored: boolean;
}
