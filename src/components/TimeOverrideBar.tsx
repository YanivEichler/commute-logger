import { useEffect, useState } from 'react';
import { applyLocalTimeToIso, formatLocalTime, nudgeIso } from '../core/time';

interface TimeOverrideBarProps {
  timestamp: string;
  onChange: (newIso: string) => void;
  error?: string | null;
  label?: string;
}

export function TimeOverrideBar({
  timestamp,
  onChange,
  error,
  label = 'Step Time',
}: TimeOverrideBarProps) {
  const [timeInput, setTimeInput] = useState(() => formatLocalTime(timestamp, true));

  useEffect(() => {
    setTimeInput(formatLocalTime(timestamp, true));
  }, [timestamp]);

  const handleManualInput = (val: string) => {
    setTimeInput(val);
    const updated = applyLocalTimeToIso(timestamp, val);
    if (updated) {
      onChange(updated);
    }
  };

  return (
    <div className="time-bar">
      <div className="time-bar-top">
        <span className="section-label" style={{ margin: 0 }}>
          {label}
        </span>
        <input
          type="time"
          step="1"
          className="time-input tabular"
          value={timeInput}
          onChange={(e) => handleManualInput(e.target.value)}
          aria-label={label}
        />
      </div>
      <div className="time-bar-controls">
        <button
          type="button"
          className="nudge-btn"
          onClick={() => onChange(nudgeIso(timestamp, -10))}
        >
          -10m
        </button>
        <button
          type="button"
          className="nudge-btn"
          onClick={() => onChange(nudgeIso(timestamp, -5))}
        >
          -5m
        </button>
        <button
          type="button"
          className="nudge-btn"
          onClick={() => onChange(nudgeIso(timestamp, -1))}
        >
          -1m
        </button>
        <button
          type="button"
          className="nudge-btn"
          onClick={() => onChange(nudgeIso(timestamp, 1))}
        >
          +1m
        </button>
        <button
          type="button"
          className="nudge-btn"
          onClick={() => onChange(new Date().toISOString())}
        >
          Now
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
