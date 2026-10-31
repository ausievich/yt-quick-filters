import React, { useState, useEffect, useRef } from 'react';
import { FilterScope, ModalProps } from '../types';
import './FilterModal.css';

export const FilterModal: React.FC<ModalProps> = ({
  isOpen,
  isEdit,
  initialName = '',
  initialQuery = '',
  index,
  scope,
  sharedAvailable,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(initialName);
  const [query, setQuery] = useState(initialQuery);
  const [selectedScope, setSelectedScope] = useState<FilterScope>(scope);
  const [isValid, setIsValid] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setQuery(initialQuery);
      setSelectedScope(scope);
      // Focus on name input when modal opens
      setTimeout(() => {
        nameInputRef.current?.focus();
      }, 0);
    }
  }, [isOpen, isEdit, initialName, initialQuery, scope]);

  useEffect(() => {
    setIsValid(name.trim() !== '' && query.trim() !== '');
  }, [name, query]);

  // Global keyboard handler for ESC key
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleGlobalKeyDown);
    }

    return () => {
      document.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [isOpen, onClose]);

  const handleSave = () => {
    if (isValid) {
      onSave(name.trim(), query.trim(), selectedScope, index);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && isValid) {
      handleSave();
    }
  };

  if (!isOpen) return null;

  // The scope of an existing filter is changed with "Make shared" / "Make personal".
  const showScopeSwitch = sharedAvailable && !isEdit;
  const title = isEdit
    ? scope === 'shared'
      ? 'Edit shared filter'
      : 'Edit quick filter'
    : 'Create quick filter';

  return (
    <>
      <div id="ytqf-modal-backdrop" onClick={onClose} />
      <div id="ytqf-modal">
        <div className="card">
          <div className="hdr">{title}</div>

          <div className="body">
            <label>Name</label>
            <input
              ref={nameInputRef}
              id="ytqf-name"
              type="text"
              placeholder="My tasks"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={name.trim() === '' ? 'error' : ''}
            />

            <label>Query</label>
            <input
              id="ytqf-query"
              type="text"
              placeholder="Assignee: me"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={query.trim() === '' ? 'error' : ''}
            />

            {showScopeSwitch && (
              <div className="ytqf-shared-setting">
                <label className="ytqf-toggle">
                  <input
                    type="checkbox"
                    id="ytqf-scope-shared"
                    checked={selectedScope === 'shared'}
                    onChange={(e) => setSelectedScope(e.target.checked ? 'shared' : 'personal')}
                  />
                  <span className="ytqf-toggle-switch"></span>
                  <span className="ytqf-toggle-text">Shared</span>
                </label>
                <span
                  className="ytqf-help-trigger"
                  role="img"
                  tabIndex={0}
                  aria-label="More information about shared filters"
                  aria-describedby="ytqf-shared-help"
                >
                  <span aria-hidden="true" className="ytqf-help-icon">
                    ?
                  </span>
                </span>
                <span id="ytqf-shared-help" role="tooltip" className="ytqf-help-tooltip">
                  Visible to everyone on the board who has this extension.
                </span>
              </div>
            )}
          </div>

          <div className="f">
            <button id="ytqf-cancel" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" id="ytqf-save" onClick={handleSave} disabled={!isValid}>
              {isEdit ? 'Save' : 'Create'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
