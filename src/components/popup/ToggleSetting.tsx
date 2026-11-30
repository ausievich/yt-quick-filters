import React, { useLayoutEffect, useRef } from 'react';

type ToggleSettingProps = {
  checked: boolean;
  disabled?: boolean;
  label: string;
  helpText?: string;
  helpId?: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
};

export const ToggleSetting: React.FC<ToggleSettingProps> = ({
  checked,
  disabled = false,
  label,
  helpText,
  helpId,
  onChange,
}) => {
  const tooltipId = helpId ?? `popup-help-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const tooltipRef = useRef<HTMLSpanElement>(null);

  // A wrapped tooltip keeps the full available width, which leaves a wide gap after the longest
  // line. Shrink it to that line so the padding stays even on both sides.
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!tooltip) return;

    tooltip.style.width = '';
    const range = document.createRange();
    range.selectNodeContents(tooltip);
    const longestLine = Math.max(...Array.from(range.getClientRects(), (rect) => rect.width));
    const style = getComputedStyle(tooltip);
    const frame =
      parseFloat(style.paddingLeft) +
      parseFloat(style.paddingRight) +
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.borderRightWidth);
    if (Number.isFinite(longestLine) && longestLine > 0) {
      tooltip.style.width = `${Math.ceil(longestLine + frame)}px`;
    }
  }, [helpText]);

  return (
    <div
      className={`popup-setting ${helpText ? 'popup-combine-setting' : ''} ${
        disabled ? 'popup-setting--disabled' : ''
      }`}
    >
      <label className="popup-toggle-label">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          className="popup-toggle-input"
        />
        <span className="popup-toggle-switch"></span>
        <span className="popup-toggle-text">{label}</span>
      </label>
      {helpText && (
        <>
          <span
            className="popup-help-trigger"
            role="img"
            tabIndex={0}
            aria-label={`More information about ${label.toLowerCase()}`}
            aria-describedby={tooltipId}
          >
            <span aria-hidden="true" className="popup-help-icon">
              ?
            </span>
          </span>
          <span ref={tooltipRef} id={tooltipId} role="tooltip" className="popup-help-tooltip">
            {helpText}
          </span>
        </>
      )}
    </div>
  );
};
