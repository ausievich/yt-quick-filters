import React from 'react';
import { FilterBarProps, SharedFilter } from '../types';
import { useDragReorder } from '../hooks/useDragReorder';
import { DaysInStatusButton } from './DaysInStatusButton';
import './FilterBar.css';

const SharedIcon: React.FC = () => (
  <svg
    className="ytqf-shared-icon"
    width="16"
    height="16"
    viewBox="0 0 16 16"
    aria-hidden="true"
    focusable="false"
  >
    <path
      fill="currentColor"
      d="M5.5 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm5 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM5.5 8.5C3.3 8.5 1 9.6 1 11.5V13h9v-1.5c0-1.9-2.3-3-4.5-3Zm5 0c-.4 0-.8 0-1.2.1 1 .7 1.7 1.7 1.7 2.9V13H15v-1.2c0-1.8-2.2-3.3-4.5-3.3Z"
    />
  </svg>
);

const getSharedTitle = (filter: SharedFilter, unsynced: boolean): string => {
  const details = `Shared · ${filter.updatedBy}, ${new Date(filter.updatedAt).toLocaleDateString()}`;
  return [filter.query, details, unsynced ? 'Not synced' : null].filter(Boolean).join('\n');
};

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  activeFilterIndices,
  sharedFilters,
  activeSharedIndices,
  sharedUnsynced,
  onFilterClick,
  onAddFilter,
  onContextMenu,
  onSharedContextMenu,
  onReorder,
  onSharedReorder,
  canEditShared,
}) => {
  const {
    containerRef: personalContainerRef,
    isDragging: isDraggingPersonal,
    getItemProps,
  } = useDragReorder(filters.length, onReorder);
  const {
    containerRef: sharedContainerRef,
    isDragging: isDraggingShared,
    getItemProps: getSharedItemProps,
  } = useDragReorder(sharedFilters.length, onSharedReorder, 'data-shared-drag-index');
  const canReorderShared = canEditShared && !sharedUnsynced;

  // Stable keys keep each button's DOM node alive across a reorder.
  const occurrences = new Map<string, number>();

  return (
    <div
      id="ytqf-bar"
      ref={personalContainerRef}
      className={isDraggingPersonal || isDraggingShared ? 'is-dragging' : undefined}
    >
      <DaysInStatusButton />

      <button className="btn ghost" onClick={onAddFilter}>
        Add filter...
      </button>

      <span ref={sharedContainerRef} className="ytqf-shared-filters">
        {sharedFilters.map((filter, index) => {
          const { className, ...dragProps } = getSharedItemProps(index);

          return (
            <button
              key={`shared:${filter.id}`}
              className={`btn ytqf-filter ytqf-shared ${activeSharedIndices.has(index) ? 'active' : ''} ${
                sharedUnsynced ? 'unsynced' : ''
              } ${canReorderShared ? className : ''}`}
              title={getSharedTitle(filter, sharedUnsynced)}
              onClick={() => onFilterClick(filter.query)}
              onContextMenu={(e) => onSharedContextMenu(e, filter, index)}
              {...(canReorderShared ? dragProps : {})}
            >
              <SharedIcon />
              <span className="lbl">{filter.label}</span>
            </button>
          );
        })}
      </span>

      {filters.map((filter, index) => {
        const fingerprint = JSON.stringify([filter.label, filter.query]);
        const occurrence = occurrences.get(fingerprint) ?? 0;
        occurrences.set(fingerprint, occurrence + 1);

        const { className, ...dragProps } = getItemProps(index);

        return (
          <button
            key={`${fingerprint}:${occurrence}`}
            className={`btn ytqf-filter ${activeFilterIndices.has(index) ? 'active' : ''} ${className}`}
            title={filter.query}
            onClick={() => onFilterClick(filter.query)}
            onContextMenu={(e) => onContextMenu(e, filter, index)}
            {...dragProps}
          >
            <span className="lbl">{filter.label}</span>
          </button>
        );
      })}
    </div>
  );
};
