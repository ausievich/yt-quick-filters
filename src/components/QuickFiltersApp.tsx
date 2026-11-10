import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Filter, FilterScope, SharedDocument, SharedFilter, SharedFilterInput } from '../types';
import {
  StorageService,
  ALLOW_MULTIPLE_FILTERS_KEY,
  DEFAULT_ALLOW_MULTIPLE_FILTERS,
  DEFAULT_SHARED_FILTERS_ENABLED,
  SHARED_BACKEND_URL,
  SHARED_FILTERS_ENABLED_KEY,
} from '../services/storage';
import { UtilsService } from '../services/utils';
import { TokenManager } from '../services/tokenManager';
import { YouTrackAPIClient } from '../services/youTrackAPIClient';
import { SharedFiltersAPI, SharedFiltersError } from '../services/sharedFiltersAPI';
import { YouTrackVersionService } from '../services/youTrackVersion';
import { useQueryParams } from '../hooks/useQueryParams';
import { FilterBar } from './FilterBar';
import { FilterModal } from './FilterModal';
import { ContextMenu } from './ContextMenu';
import { DaysInStatusUI } from '../services/daysInStatusUI';
import { trackEvent } from '../services/analytics';
import {
  getActiveFilterIndices,
  normalizeQuery,
  toggleFilterInQuery,
} from '../services/queryComposer';

interface ContextMenuState {
  isOpen: boolean;
  x: number;
  y: number;
  item: Filter | null;
  index: number;
  scope: FilterScope;
}

interface ModalState {
  isOpen: boolean;
  isEdit: boolean;
  initialName?: string;
  initialQuery?: string;
  index?: number;
  scope: FilterScope;
}

const toSharedInputs = (filters: SharedFilter[]): SharedFilterInput[] =>
  filters.map(({ id, label, query }) => ({ id, label, query }));

const reorderFilters = <T extends Filter>(filters: T[], from: number, to: number): T[] => {
  if (from < 0 || from >= filters.length || to < 0 || to >= filters.length) {
    return filters;
  }

  const reorderedFilters = [...filters];
  const [movedFilter] = reorderedFilters.splice(from, 1);
  reorderedFilters.splice(to, 0, movedFilter);
  return reorderedFilters;
};

const getCopyLabel = (base: string, filters: Filter[]): string => {
  const labels = new Set(filters.map((filter) => filter.label));
  let copyLabel = `${base} (copy)`;
  let suffix = 2;

  while (labels.has(copyLabel)) {
    copyLabel = `${base} (copy ${suffix})`;
    suffix++;
  }

  return copyLabel;
};

type SharedSaveResult = 'saved' | 'conflict' | 'failed';

export const QuickFiltersApp: React.FC = () => {
  const [filters, setFilters] = useState<Filter[]>([]);
  const [optimisticQuery, setOptimisticQuery] = useState<string | null>(null);
  const [allowMultipleFilters, setAllowMultipleFilters] = useState<boolean>(
    DEFAULT_ALLOW_MULTIPLE_FILTERS,
  );
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    isOpen: false,
    x: 0,
    y: 0,
    item: null,
    index: -1,
    scope: 'personal',
  });
  const [modal, setModal] = useState<ModalState>({
    isOpen: false,
    isEdit: false,
    scope: 'personal',
  });
  const [sharedEnabled, setSharedEnabled] = useState<boolean>(DEFAULT_SHARED_FILTERS_ENABLED);
  const [sharedFilters, setSharedFilters] = useState<SharedFilter[]>([]);
  const [sharedUnsynced, setSharedUnsynced] = useState(false);
  const [canEditShared, setCanEditShared] = useState(false);
  const sharedVersionRef = useRef(0);
  // Whether the user can edit each board, asked once per board: the check is a write request.
  const editChecksRef = useRef(new Map<string, boolean>());

  const storageService = StorageService.getInstance();
  const utilsService = UtilsService.getInstance();
  const versionService = YouTrackVersionService.getInstance();
  const daysInStatusUI = DaysInStatusUI.getInstance();

  // State to hold the DOM node for the portal
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);

  // Use custom hook for working with query parameters
  const { query: currentQuery, pathname } = useQueryParams();

  const { id: boardId } = storageService.getBoardInfo();
  const sharedApi = useMemo(
    () => (sharedEnabled ? new SharedFiltersAPI(SHARED_BACKEND_URL) : null),
    [sharedEnabled],
  );
  const sharedActive = sharedApi !== null && boardId !== 'default';

  const loadFilters = useCallback(async () => {
    try {
      const loadedFilters = await storageService.getFilters();
      setFilters(loadedFilters);
    } catch (error) {
      console.error('Failed to load filters:', error);
    }
  }, [storageService]);

  // Effect to find the target elements for the portals
  useEffect(() => {
    const findTargetElements = () => {
      const filterTarget = versionService.getTargetElement();
      return { filterTarget };
    };

    // Try immediately first
    const { filterTarget } = findTargetElements();
    if (filterTarget) {
      setPortalTarget(filterTarget);
    }

    // Keep observing DOM changes to reattach after SPA navigation
    const observer = new MutationObserver(() => {
      const { filterTarget } = findTargetElements();
      if (filterTarget) {
        setPortalTarget(filterTarget);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => observer.disconnect();
  }, [versionService]);

  // Reload filters when pathname changes (board change)
  useEffect(() => {
    loadFilters();
  }, [pathname, loadFilters]);

  const applySharedDocument = useCallback(
    (document: SharedDocument) => {
      setSharedFilters(document.filters);
      setSharedUnsynced(false);
      sharedVersionRef.current = document.version;
      const cacheKey = `${TokenManager.getInstance().getApiBaseUrlForCurrentDomain()}|${boardId}`;
      void storageService.setSharedCache(cacheKey, document);
    },
    [storageService, boardId],
  );

  // Load the shared filters of the board: the cached copy first, then the backend.
  useEffect(() => {
    setCanEditShared(editChecksRef.current.get(boardId) ?? false);

    if (!sharedApi || !sharedActive) {
      setSharedFilters([]);
      setSharedUnsynced(false);
      sharedVersionRef.current = 0;
      return;
    }

    let cancelled = false;
    const cacheKey = `${TokenManager.getInstance().getApiBaseUrlForCurrentDomain()}|${boardId}`;

    void (async () => {
      const cached = await storageService.getSharedCache(cacheKey);
      if (cancelled) return;
      setSharedFilters(cached?.filters ?? []);
      sharedVersionRef.current = cached?.version ?? 0;

      try {
        const document = await sharedApi.fetchFilters(boardId);
        if (!cancelled) applySharedDocument(document);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof SharedFiltersError && (error.status === 401 || error.status === 403)) {
          // No access to the board: do not keep showing its cached shared filters.
          setSharedFilters([]);
          setSharedUnsynced(false);
          sharedVersionRef.current = 0;
          return;
        }
        console.warn('Failed to load shared filters:', error);
        setSharedUnsynced(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sharedApi, sharedActive, boardId, pathname, storageService, applySharedDocument]);

  const ensureCanEditShared = useCallback(async () => {
    if (!sharedActive) return;

    const known = editChecksRef.current.get(boardId);
    if (known !== undefined) {
      setCanEditShared(known);
      return;
    }

    const result = await YouTrackAPIClient.getInstance().canEditBoard(boardId);
    editChecksRef.current.set(boardId, result);
    setCanEditShared(result);
  }, [sharedActive, boardId]);

  // Reordering needs the same board-edit permission as editing and deleting.
  // Check it as soon as shared filters are available, rather than waiting for a
  // context menu or the Add filter button to be opened first.
  useEffect(() => {
    void ensureCanEditShared();
  }, [ensureCanEditShared]);

  useEffect(() => {
    setOptimisticQuery(null);
  }, [currentQuery]);

  // Follow the settings, including changes made from the popup while the board is open.
  useEffect(() => {
    void storageService.getAllowMultipleFilters().then(setAllowMultipleFilters);
    void storageService.getSharedFiltersEnabled().then(setSharedEnabled);

    const handleStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'sync') return;

      const multipleChange = changes[ALLOW_MULTIPLE_FILTERS_KEY];
      if (multipleChange) {
        setAllowMultipleFilters(multipleChange.newValue ?? DEFAULT_ALLOW_MULTIPLE_FILTERS);
      }
      const enabledChange = changes[SHARED_FILTERS_ENABLED_KEY];
      if (enabledChange) {
        setSharedEnabled(enabledChange.newValue ?? DEFAULT_SHARED_FILTERS_ENABLED);
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => chrome.storage.onChanged.removeListener(handleStorageChange);
  }, [storageService]);

  // Initialize DaysInStatusUI
  useEffect(() => {
    const initDaysInStatus = async () => {
      await daysInStatusUI.start();
    };

    initDaysInStatus();

    return () => {
      daysInStatusUI.stop();
    };
  }, [daysInStatusUI]);

  const effectiveQuery = optimisticQuery ?? currentQuery;

  const handleFilterClick = useCallback(
    (query: string) => {
      let nextQuery = query;
      if (allowMultipleFilters) {
        nextQuery = toggleFilterInQuery(effectiveQuery, query);
      } else if (normalizeQuery(effectiveQuery) === normalizeQuery(query)) {
        nextQuery = '';
      }

      trackEvent('filter_toggled');

      setOptimisticQuery(nextQuery);
      void utilsService.setQuery(nextQuery);
    },
    [utilsService, effectiveQuery, allowMultipleFilters],
  );

  const handleAddFilter = useCallback(() => {
    void ensureCanEditShared();
    setModal({
      isOpen: true,
      isEdit: false,
      scope: 'personal',
    });
  }, [ensureCanEditShared]);

  const openContextMenu = useCallback(
    (e: React.MouseEvent, item: Filter, index: number, scope: FilterScope) => {
      e.preventDefault();
      e.stopPropagation();
      void ensureCanEditShared();
      setContextMenu({
        isOpen: true,
        x: e.clientX,
        y: e.clientY,
        item,
        index,
        scope,
      });
    },
    [ensureCanEditShared],
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, item: Filter, index: number) =>
      openContextMenu(e, item, index, 'personal'),
    [openContextMenu],
  );

  const handleSharedContextMenu = useCallback(
    (e: React.MouseEvent, item: SharedFilter, index: number) =>
      openContextMenu(e, item, index, 'shared'),
    [openContextMenu],
  );

  const closeContextMenu = useCallback(() => {
    setContextMenu({
      isOpen: false,
      x: 0,
      y: 0,
      item: null,
      index: -1,
      scope: 'personal',
    });
  }, []);

  const handleEditFilter = useCallback(
    (item: Filter, index: number) => {
      closeContextMenu();
      setModal({
        isOpen: true,
        isEdit: true,
        initialName: item.label,
        initialQuery: item.query,
        index,
        scope: contextMenu.scope,
      });
    },
    [closeContextMenu, contextMenu.scope],
  );

  // Saves the whole shared list. A stale version (409) refreshes it and asks to retry.
  const saveSharedFilters = useCallback(
    async (inputs: SharedFilterInput[]): Promise<SharedSaveResult> => {
      if (!sharedApi) return 'failed';

      try {
        applySharedDocument(await sharedApi.saveFilters(boardId, inputs, sharedVersionRef.current));
        return 'saved';
      } catch (error) {
        if (error instanceof SharedFiltersError && error.latest) {
          applySharedDocument(error.latest);
          window.alert(
            'The shared filters were changed by someone else and have been refreshed. Please try again.',
          );
          return 'conflict';
        } else if (error instanceof SharedFiltersError && error.status === 403) {
          editChecksRef.current.set(boardId, false);
          setCanEditShared(false);
          window.alert("You can't change shared filters on this board.");
        } else {
          console.error('Failed to save shared filters:', error);
          window.alert('Could not save the shared filters. Check the connection and try again.');
        }
        return 'failed';
      }
    },
    [sharedApi, boardId, applySharedDocument],
  );

  const handleDuplicateFilter = useCallback(
    async (item: Filter, index: number) => {
      closeContextMenu();
      try {
        if (contextMenu.scope === 'shared') {
          const copy = {
            label: getCopyLabel(item.label, sharedFilters),
            query: item.query,
          };
          const next = toSharedInputs(sharedFilters);
          next.splice(index + 1, 0, copy);
          await saveSharedFilters(next);
          return;
        }

        await storageService.duplicateFilter(index);
        trackEvent('filter_duplicated', { board_filter_count: filters.length + 1 });
        await loadFilters();
      } catch (error) {
        console.error('Failed to duplicate filter:', error);
      }
    },
    [
      closeContextMenu,
      contextMenu.scope,
      sharedFilters,
      saveSharedFilters,
      storageService,
      loadFilters,
      filters.length,
    ],
  );

  const handleDeleteFilter = useCallback(
    async (index: number) => {
      closeContextMenu();
      if (contextMenu.scope === 'shared') {
        await saveSharedFilters(toSharedInputs(sharedFilters).filter((_, i) => i !== index));
        return;
      }

      try {
        await storageService.deleteFilter(index);
        trackEvent('filter_deleted', { board_filter_count: Math.max(filters.length - 1, 0) });
        await loadFilters();
      } catch (error) {
        console.error('Failed to delete filter:', error);
      }
    },
    [
      closeContextMenu,
      contextMenu.scope,
      saveSharedFilters,
      sharedFilters,
      storageService,
      loadFilters,
      filters.length,
    ],
  );

  const handleReorderFilter = useCallback(
    async (from: number, to: number) => {
      setFilters((currentFilters) => reorderFilters(currentFilters, from, to));

      try {
        await storageService.moveFilter(from, to);
        trackEvent('filters_reordered');
      } catch (error) {
        console.error('Failed to reorder filter:', error);
        await loadFilters();
      }
    },
    [storageService, loadFilters],
  );

  const handleReorderSharedFilter = useCallback(
    async (from: number, to: number) => {
      if (!canEditShared) return;

      const previousFilters = sharedFilters;
      const reorderedFilters = reorderFilters(previousFilters, from, to);
      setSharedFilters(reorderedFilters);

      const result = await saveSharedFilters(toSharedInputs(reorderedFilters));
      if (result === 'failed') setSharedFilters(previousFilters);
    },
    [canEditShared, saveSharedFilters, sharedFilters],
  );

  const handleModalClose = useCallback(() => {
    setModal({
      isOpen: false,
      isEdit: false,
      scope: 'personal',
    });
  }, []);

  const handleModalSave = useCallback(
    async (name: string, query: string, scope: FilterScope, index?: number) => {
      try {
        const isEdit = modal.isEdit && typeof index === 'number';
        const changesScope = isEdit && scope !== modal.scope;

        if (changesScope && scope === 'shared') {
          const result = await saveSharedFilters([
            ...toSharedInputs(sharedFilters),
            { label: name, query },
          ]);
          if (result !== 'saved') return;

          await storageService.deleteFilter(index);
          await loadFilters();
        } else if (changesScope) {
          // Keep a local copy first: an unsuccessful backend save must not make
          // the shared filter disappear for the user.
          await storageService.addFilter({ label: name, query });
          const result = await saveSharedFilters(
            toSharedInputs(sharedFilters).filter((_, sharedIndex) => sharedIndex !== index),
          );
          if (result !== 'saved') {
            await loadFilters();
            return;
          }
          await loadFilters();
        } else if (scope === 'shared') {
          const current = toSharedInputs(sharedFilters);
          const result = await saveSharedFilters(
            isEdit
              ? current.map((filter, i) =>
                  i === index ? { ...filter, label: name, query } : filter,
                )
              : [...current, { label: name, query }],
          );
          if (result !== 'saved') return;
        } else {
          if (isEdit) {
            await storageService.updateFilter(index, { label: name, query });
            trackEvent('filter_edited');
          } else {
            await storageService.addFilter({ label: name, query });
            trackEvent('filter_created', { board_filter_count: filters.length + 1 });
          }
          await loadFilters();
        }
        handleModalClose();
      } catch (error) {
        console.error('Failed to save filter:', error);
      }
    },
    [
      modal.isEdit,
      modal.scope,
      sharedFilters,
      saveSharedFilters,
      storageService,
      loadFilters,
      handleModalClose,
      filters.length,
    ],
  );

  // With the setting off, preserve the original one-active-filter behaviour.
  const getActiveIndices = (list: Filter[]): Set<number> => {
    if (allowMultipleFilters) return getActiveFilterIndices(list, effectiveQuery);

    const singleIndex = list.findIndex(
      (filter) => normalizeQuery(filter.query) === normalizeQuery(effectiveQuery),
    );
    return new Set(singleIndex >= 0 ? [singleIndex] : []);
  };
  const activeFilterIndices = getActiveIndices(filters);
  const activeSharedIndices = getActiveIndices(sharedFilters);

  const filterBar = (
    <FilterBar
      filters={filters}
      activeFilterIndices={activeFilterIndices}
      sharedFilters={sharedFilters}
      activeSharedIndices={activeSharedIndices}
      sharedUnsynced={sharedUnsynced}
      onFilterClick={handleFilterClick}
      onAddFilter={handleAddFilter}
      onContextMenu={handleContextMenu}
      onSharedContextMenu={handleSharedContextMenu}
      onReorder={handleReorderFilter}
      onSharedReorder={handleReorderSharedFilter}
      canEditShared={canEditShared}
    />
  );

  return (
    <>
      {/* Render FilterBar */}
      {portalTarget ? ReactDOM.createPortal(filterBar, portalTarget) : filterBar}

      {/* Render context menu and modal in document.body for proper layering */}
      {contextMenu.isOpen &&
        contextMenu.item &&
        ReactDOM.createPortal(
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            item={contextMenu.item}
            index={contextMenu.index}
            scope={contextMenu.scope}
            canEditShared={canEditShared}
            onEdit={handleEditFilter}
            onDuplicate={handleDuplicateFilter}
            onDelete={handleDeleteFilter}
            onClose={closeContextMenu}
          />,
          document.body,
        )}

      {modal.isOpen &&
        ReactDOM.createPortal(
          <FilterModal
            isOpen={modal.isOpen}
            isEdit={modal.isEdit}
            initialName={modal.initialName}
            initialQuery={modal.initialQuery}
            index={modal.index}
            scope={modal.scope}
            sharedAvailable={sharedActive && canEditShared}
            onClose={handleModalClose}
            onSave={handleModalSave}
          />,
          document.body,
        )}
    </>
  );
};
