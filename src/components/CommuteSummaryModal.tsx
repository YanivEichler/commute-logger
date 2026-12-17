import { useMemo, useState } from 'react';
import { computeCommuteSummary, deriveLegs } from '../core/deriveLegs';
import { COMMUTE_QUICK_TAGS, WEATHER_OPTIONS } from '../core/seedData';
import { validateEventTimestamp } from '../core/stateMachine';
import {
  formatCommuteHeadline,
  formatDateFriendly,
  formatDurationHuman,
  formatLocalTime,
} from '../core/time';
import type { Commute, CommuteEvent, WeatherKind } from '../core/types';
import { TimelineList } from './TimelineList';
import { TimeOverrideBar } from './TimeOverrideBar';

interface CommuteSummaryModalProps {
  commute: Commute;
  isJustFinished?: boolean;
  onUpdateCommuteMeta: (patch: Partial<Pick<Commute, 'weather' | 'tags' | 'note'>>) => void;
  onUpdateEndTimestamp?: (endEventId: string, newIso: string) => void;
  onSelectEvent: (event: CommuteEvent) => void;
  onDeleteCommute?: () => void;
  onClose: () => void;
}

export function CommuteSummaryModal({
  commute,
  isJustFinished,
  onUpdateCommuteMeta,
  onUpdateEndTimestamp,
  onSelectEvent,
  onDeleteCommute,
  onClose,
}: CommuteSummaryModalProps) {
  const [endTimeError, setEndTimeError] = useState<string | null>(null);
  const [showLegs, setShowLegs] = useState(true);

  const legs = useMemo(() => deriveLegs(commute), [commute]);
  const summary = useMemo(() => computeCommuteSummary(commute, legs), [commute, legs]);
  const endEvent = useMemo(
    () => [...commute.events].reverse().find((e) => e.type === 'commute_end') ?? null,
    [commute.events]
  );

  const totalForBar = Math.max(1, summary.totalElapsedSec);
  const walkPct = (summary.totalWalkSec / totalForBar) * 100;
  const waitPct = (summary.totalWaitSec / totalForBar) * 100;
  const ridePct = (summary.totalRideSec / totalForBar) * 100;
  const pausePct = (summary.pauseDurationSec / totalForBar) * 100;

  const toggleTag = (tag: string) => {
    const exists = commute.tags.includes(tag);
    const next = exists ? commute.tags.filter((t) => t !== tag) : [...commute.tags, tag];
    onUpdateCommuteMeta({ tags: next });
  };

  const toggleWeather = (w: WeatherKind) => {
    onUpdateCommuteMeta({ weather: commute.weather === w ? null : w });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">
              {isJustFinished ? 'Commute Completed!' : 'Commute Details'}
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {commute.origin === 'home' ? 'Home -> Work' : 'Work -> Home'} ·{' '}
              {formatDateFriendly(commute.startedAt)} · {formatLocalTime(commute.startedAt, false)}
              {commute.endedAt ? ` - ${formatLocalTime(commute.endedAt, false)}` : ''}
            </p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose}>
            Done
          </button>
        </div>

        {/* Headline Total / Pause / Net */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: '1.05rem', fontWeight: 800 }}>
            {formatCommuteHeadline(summary)}
          </div>

          <div className="breakdown-bar">
            {walkPct > 0 && <div className="bar-walk" style={{ width: `${walkPct}%` }} />}
            {waitPct > 0 && <div className="bar-wait" style={{ width: `${waitPct}%` }} />}
            {ridePct > 0 && <div className="bar-ride" style={{ width: `${ridePct}%` }} />}
            {pausePct > 0 && <div className="bar-pause" style={{ width: `${pausePct}%` }} />}
          </div>

          <div className="breakdown-legend">
            <div className="legend-item">
              <span className="legend-dot bar-walk" />
              <span>Walk: {formatDurationHuman(summary.totalWalkSec)}</span>
            </div>
            <div className="legend-item">
              <span className="legend-dot bar-wait" />
              <span>Wait: {formatDurationHuman(summary.totalWaitSec)}</span>
            </div>
            <div className="legend-item">
              <span className="legend-dot bar-ride" />
              <span>Ride: {formatDurationHuman(summary.totalRideSec)}</span>
            </div>
            <div className="legend-item">
              <span className="legend-dot bar-pause" />
              <span>Pause: {formatDurationHuman(summary.pauseDurationSec)}</span>
            </div>
          </div>

          <div className="history-meta" style={{ paddingTop: 4 }}>
            <span>{summary.numRides} ride(s)</span>
            <span>· {summary.numTransfers} transfer(s)</span>
            {summary.abandonedWaits > 0 && <span>· {summary.abandonedWaits} changed plan</span>}
            {summary.incidentsCount > 0 && <span>· {summary.incidentsCount} incident(s)</span>}
          </div>
        </div>

        {/* Editable End Time (helpful if user forgot to stop right away) */}
        {endEvent && onUpdateEndTimestamp && (
          <TimeOverrideBar
            timestamp={endEvent.timestamp}
            label="Arrival Time"
            error={endTimeError}
            onChange={(newIso) => {
              const check = validateEventTimestamp(commute.events, endEvent.id, newIso);
              if (!check.valid) {
                setEndTimeError(check.reason ?? 'Invalid time');
              } else {
                setEndTimeError(null);
                onUpdateEndTimestamp(endEvent.id, newIso);
              }
            }}
          />
        )}

        {/* Weather */}
        <div>
          <p className="section-label">Weather</p>
          <div className="chip-grid">
            {WEATHER_OPTIONS.map((w) => (
              <button
                key={w.value}
                type="button"
                className={`chip small ${commute.weather === w.value ? 'selected' : ''}`}
                onClick={() => toggleWeather(w.value)}
              >
                <span>{w.emoji}</span>
                <span>{w.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Quick Tags */}
        <div>
          <p className="section-label">Quick Tags</p>
          <div className="chip-grid">
            {COMMUTE_QUICK_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`chip small ${commute.tags.includes(tag) ? 'selected' : ''}`}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Commute Note */}
        <div>
          <p className="section-label">Commute Note</p>
          <textarea
            className="textarea-input"
            placeholder="Overall notes (e.g. smooth trip, Luas delay, roadworks)..."
            value={commute.note}
            onChange={(e) => onUpdateCommuteMeta({ note: e.target.value })}
          />
        </div>

        {/* Derived Legs Preview */}
        <div className="timeline-box">
          <button
            type="button"
            className="timeline-toggle"
            onClick={() => setShowLegs((prev) => !prev)}
          >
            <span>Derived Legs ({legs.length})</span>
            <span>{showLegs ? 'Hide' : 'Show'}</span>
          </button>
          {showLegs && (
            <div className="timeline-list">
              {legs.map((leg) => (
                <div key={leg.legSeq} className="timeline-item" style={{ cursor: 'default' }}>
                  <span className="timeline-time tabular">
                    {formatDurationHuman(leg.durationSec)}
                  </span>
                  <div className="timeline-body">
                    <div className="timeline-title">
                      <span style={{ textTransform: 'capitalize' }}>{leg.legType}</span>
                      {leg.lineName && <strong>{leg.lineName}</strong>}
                      {leg.mode && <span className={`mode-badge ${leg.mode}`}>{leg.mode}</span>}
                      {leg.zeroWait && <span className="mode-badge tram">0s wait</span>}
                      {leg.waitOutcome === 'changed_plan' && (
                        <span className="mode-badge bus">changed plan</span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {leg.fromStopName ?? '?'}
                      {leg.toStopName && leg.toStopName !== leg.fromStopName
                        ? ` -> ${leg.toStopName}`
                        : ''}
                    </div>
                    {leg.note && <div className="timeline-note">&ldquo;{leg.note}&rdquo;</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Raw Editable Events */}
        <div className="timeline-box">
          <div className="timeline-toggle" style={{ cursor: 'default' }}>
            <span>Raw Timestamped Events ({commute.events.length}) — tap any to edit</span>
          </div>
          <TimelineList commute={commute} onSelectEvent={onSelectEvent} />
        </div>

        <button type="button" className="action-btn primary-ride" onClick={onClose}>
          {isJustFinished ? 'Save & Finish' : 'Close'}
        </button>

        {onDeleteCommute && (
          <button
            type="button"
            className="action-btn incident"
            onClick={() => {
              if (window.confirm('Permanently delete this commute?')) {
                onDeleteCommute();
              }
            }}
          >
            Delete Commute
          </button>
        )}
      </div>
    </div>
  );
}
