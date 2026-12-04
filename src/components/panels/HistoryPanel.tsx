import React, { useEffect, useRef } from 'react';
import type { HistoryEntry } from '../../types/editor';

interface HistoryPanelProps {
  active: boolean;
  historyStack: HistoryEntry[];
  historyIndex: number;
  onJumpToIndex: (index: number) => void;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  active,
  historyStack,
  historyIndex,
  onJumpToIndex,
}) => {
  const currentBtnRef = useRef<HTMLButtonElement | null>(null);
  const total = historyStack.length;
  const stepLabel =
    total === 0 ? '0 steps' : `Step ${Math.max(1, historyIndex + 1)} of ${total}`;

  useEffect(() => {
    if (active && currentBtnRef.current && typeof currentBtnRef.current.scrollIntoView === 'function') {
      currentBtnRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [active, historyIndex]);

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-history"
      data-panel="history"
      aria-label="Edit history steps"
    >
      <div className="history-header-row">
        <span className="history-step-label" id="history-step-label">
          {stepLabel}
        </span>
        <span className="history-hint">Tap any step to jump</span>
      </div>
      <div className="history-list" id="history-list" role="list">
        {historyStack.map((entry, idx) => {
          const isCurrent = idx === historyIndex;
          const isFuture = idx > historyIndex;
          const label =
            entry.label && entry.label.trim()
              ? entry.label.trim()
              : idx === 0
                ? 'Original'
                : `Edit ${idx}`;
          return (
            <button
              key={`${idx}-${entry.timestamp}`}
              ref={isCurrent ? currentBtnRef : undefined}
              type="button"
              className={`history-step-btn${isCurrent ? ' is-current' : ''}${
                isFuture ? ' is-redo-future' : ''
              }`}
              role="listitem"
              aria-current={isCurrent ? 'step' : 'false'}
              onClick={() => onJumpToIndex(idx)}
            >
              <span className="history-step-left">
                <span className="history-step-index">{idx + 1}</span>
                <span className="history-step-name">{label}</span>
              </span>
              {isCurrent && <span className="history-step-tag">Current</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
};
