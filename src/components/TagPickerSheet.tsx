import { useMemo, useState } from 'react';
import { PAUSE_PRESET_NOTES } from '../core/seedData';
import { rankLines, rankStops } from '../core/suggestions';
import type {
  Commute,
  LineRef,
  PlaceType,
  Stop,
  StopRef,
  TransitLine,
  TransitMode,
  WaitIncidentKind,
} from '../core/types';
import { TimeOverrideBar } from './TimeOverrideBar';

export type PickerSheetConfig =
  | {
      kind: 'reached_stop';
      eventId: string;
      initialTimestamp: string;
      origin: PlaceType;
      previousStop: StopRef | null;
    }
  | {
      kind: 'boarded';
      eventId: string;
      initialTimestamp: string;
      waitingStop: StopRef | null;
    }
  | {
      kind: 'boarded_immediate';
      reachedEventId: string;
      boardedEventId: string;
      initialTimestamp: string;
      origin: PlaceType;
      previousStop: StopRef | null;
    }
  | {
      kind: 'got_off';
      eventId: string;
      initialTimestamp: string;
      ridingLine: LineRef | null;
      destination: PlaceType;
    }
  | {
      kind: 'pause';
      eventId: string;
      initialTimestamp: string;
    }
  | {
      kind: 'wait_incident';
      initialTimestamp: string;
      initialKind: WaitIncidentKind;
      waitingStop: StopRef | null;
    }
  | {
      kind: 'add_note';
      eventId: string;
      stepLabel: string;
    };

interface TagPickerSheetProps {
  config: PickerSheetConfig;
  stops: Stop[];
  lines: TransitLine[];
  history: Commute[];
  validateTimestamp?: (eventId: string, newIso: string) => { valid: boolean; reason?: string };
  onCreateStop: (name: string, mode: TransitMode) => Stop;
  onCreateLine: (name: string, mode: TransitMode) => TransitLine;
  onCommitReachedStop: (eventId: string, stop: Stop, timestamp: string, note: string) => void;
  onCommitBoarded: (eventId: string, line: TransitLine, timestamp: string, note: string) => void;
  onCommitBoardedImmediate: (
    reachedEventId: string,
    boardedEventId: string,
    stop: Stop,
    line: TransitLine,
    timestamp: string,
    note: string
  ) => void;
  onCommitGotOff: (
    eventId: string,
    stop: Stop,
    nextAction: 'walking' | 'waiting' | 'finish',
    timestamp: string,
    note: string
  ) => void;
  onCommitPause: (eventId: string, timestamp: string, note: string) => void;
  onCommitWaitIncident: (
    incidentKind: WaitIncidentKind,
    line: TransitLine | null,
    timestamp: string,
    note: string
  ) => void;
  onCommitNote: (eventId: string, note: string) => void;
  onClose: () => void;
}

export function TagPickerSheet(props: TagPickerSheetProps) {
  const { config, stops, lines, history, onClose } = props;

  const [timestamp, setTimestamp] = useState(
    'initialTimestamp' in config ? config.initialTimestamp : new Date().toISOString()
  );
  const [timeError, setTimeError] = useState<string | null>(null);
  const [note, setNote] = useState('');

  // Stop / Line search & inline create state
  const [stopQuery, setStopQuery] = useState('');
  const [newStopMode, setNewStopMode] = useState<TransitMode>(
    config.kind === 'got_off' && config.ridingLine?.mode ? config.ridingLine.mode : 'bus'
  );
  const [lineQuery, setLineQuery] = useState('');
  const [newLineMode, setNewLineMode] = useState<TransitMode>(
    config.kind === 'boarded' && config.waitingStop?.mode ? config.waitingStop.mode : 'bus'
  );

  // Multi-field selections
  const [selectedStop, setSelectedStop] = useState<Stop | null>(null);
  const [selectedLine, setSelectedLine] = useState<TransitLine | null>(null);
  const [gotOffNext, setGotOffNext] = useState<'walking' | 'waiting' | 'finish'>('walking');
  const [incidentKind, setIncidentKind] = useState<WaitIncidentKind>(
    config.kind === 'wait_incident' ? config.initialKind : 'bus_full'
  );

  const handleTimestampChange = (newIso: string) => {
    setTimestamp(newIso);
    if ('eventId' in config && props.validateTimestamp) {
      const check = props.validateTimestamp(config.eventId, newIso);
      setTimeError(check.valid ? null : check.reason ?? 'Invalid time');
    } else if (config.kind === 'boarded_immediate' && props.validateTimestamp) {
      const check = props.validateTimestamp(config.reachedEventId, newIso);
      setTimeError(check.valid ? null : check.reason ?? 'Invalid time');
    } else {
      setTimeError(null);
    }
  };

  const rankedStops = useMemo(() => {
    const q = stopQuery.trim().toLowerCase();
    const filtered = q ? stops.filter((s) => s.name.toLowerCase().includes(q)) : stops;
    if (config.kind === 'reached_stop' || config.kind === 'boarded_immediate') {
      return rankStops(filtered, history, {
        origin: config.origin,
        previousStop: config.previousStop,
      });
    }
    if (config.kind === 'got_off') {
      return rankStops(filtered, history, {
        ridingLine: config.ridingLine,
        preferredMode: config.ridingLine?.mode ?? null,
      });
    }
    return { recommended: [], others: filtered };
  }, [stops, stopQuery, history, config]);

  const rankedLines = useMemo(() => {
    const q = lineQuery.trim().toLowerCase();
    const filtered = q ? lines.filter((l) => l.name.toLowerCase().includes(q)) : lines;
    const waitingStop: StopRef | null =
      config.kind === 'boarded'
        ? config.waitingStop
        : config.kind === 'wait_incident'
          ? config.waitingStop
          : config.kind === 'boarded_immediate' && selectedStop
            ? { id: selectedStop.id, name: selectedStop.name, mode: selectedStop.mode }
            : null;
    return rankLines(filtered, history, { waitingStop });
  }, [lines, lineQuery, history, config, selectedStop]);

  const handleAddStopInline = () => {
    const trimmed = stopQuery.trim();
    if (!trimmed) return;
    const created = props.onCreateStop(trimmed, newStopMode);
    setStopQuery('');
    if (config.kind === 'reached_stop') {
      if (!timeError) {
        props.onCommitReachedStop(config.eventId, created, timestamp, note);
      }
    } else {
      setSelectedStop(created);
      setNewLineMode(created.mode);
    }
  };

  const handleAddLineInline = () => {
    const trimmed = lineQuery.trim();
    if (!trimmed) return;
    const created = props.onCreateLine(trimmed, newLineMode);
    setLineQuery('');
    if (config.kind === 'boarded') {
      if (!timeError) {
        props.onCommitBoarded(config.eventId, created, timestamp, note);
      }
    } else {
      setSelectedLine(created);
    }
  };

  const renderStopPicker = (onPick: (stop: Stop) => void, activeStopId?: string | null) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="inline-add-row">
        <input
          type="text"
          className="text-input"
          placeholder="Search or type new stop name..."
          value={stopQuery}
          onChange={(e) => setStopQuery(e.target.value)}
        />
      </div>

      {stopQuery.trim().length > 0 && (
        <div className="inline-add-row">
          <div className="segmented" style={{ width: 136 }}>
            <button
              type="button"
              className={`seg-btn ${newStopMode === 'bus' ? 'active wait' : ''}`}
              onClick={() => setNewStopMode('bus')}
            >
              Bus
            </button>
            <button
              type="button"
              className={`seg-btn ${newStopMode === 'tram' ? 'active finish' : ''}`}
              onClick={() => setNewStopMode('tram')}
            >
              Tram
            </button>
          </div>
          <button
            type="button"
            className="action-btn primary-walk"
            style={{ minHeight: 42, fontSize: '0.88rem' }}
            onClick={handleAddStopInline}
          >
            + Add &ldquo;{stopQuery.trim()}&rdquo;
          </button>
        </div>
      )}

      {rankedStops.recommended.length > 0 && (
        <div>
          <p className="section-label">Likely Stops</p>
          <div className="chip-grid">
            {rankedStops.recommended.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`chip recommended ${activeStopId === s.id ? 'selected' : ''}`}
                onClick={() => onPick(s)}
              >
                <span>{s.name}</span>
                <span className={`mode-badge ${s.mode}`}>{s.mode}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {rankedStops.others.length > 0 && (
        <div>
          <p className="section-label">All Stops</p>
          <div className="chip-grid">
            {rankedStops.others.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`chip ${activeStopId === s.id ? 'selected' : ''}`}
                onClick={() => onPick(s)}
              >
                <span>{s.name}</span>
                <span className={`mode-badge ${s.mode}`}>{s.mode}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderLinePicker = (onPick: (line: TransitLine) => void, activeLineId?: string | null) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="inline-add-row">
        <input
          type="text"
          className="text-input"
          placeholder="Search or type new line (e.g. F1, 151, Red)..."
          value={lineQuery}
          onChange={(e) => setLineQuery(e.target.value)}
        />
      </div>

      {lineQuery.trim().length > 0 && (
        <div className="inline-add-row">
          <div className="segmented" style={{ width: 136 }}>
            <button
              type="button"
              className={`seg-btn ${newLineMode === 'bus' ? 'active wait' : ''}`}
              onClick={() => setNewLineMode('bus')}
            >
              Bus
            </button>
            <button
              type="button"
              className={`seg-btn ${newLineMode === 'tram' ? 'active finish' : ''}`}
              onClick={() => setNewLineMode('tram')}
            >
              Tram
            </button>
          </div>
          <button
            type="button"
            className="action-btn primary-ride"
            style={{ minHeight: 42, fontSize: '0.88rem' }}
            onClick={handleAddLineInline}
          >
            + Add &ldquo;{lineQuery.trim()}&rdquo;
          </button>
        </div>
      )}

      {rankedLines.recommended.length > 0 && (
        <div>
          <p className="section-label">Likely Lines</p>
          <div className="chip-grid">
            {rankedLines.recommended.map((l) => (
              <button
                key={l.id}
                type="button"
                className={`chip recommended ${activeLineId === l.id ? 'selected' : ''}`}
                onClick={() => onPick(l)}
              >
                <span>{l.name}</span>
                <span className={`mode-badge ${l.mode}`}>{l.mode}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {rankedLines.others.length > 0 && (
        <div>
          <p className="section-label">Other Lines</p>
          <div className="chip-grid">
            {rankedLines.others.map((l) => (
              <button
                key={l.id}
                type="button"
                className={`chip ${activeLineId === l.id ? 'selected' : ''}`}
                onClick={() => onPick(l)}
              >
                <span>{l.name}</span>
                <span className={`mode-badge ${l.mode}`}>{l.mode}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />

        {config.kind === 'reached_stop' && (
          <>
            <div className="sheet-header">
              <h2 className="sheet-title">Which stop did you reach?</h2>
              <button type="button" className="sheet-close" onClick={onClose}>
                Later
              </button>
            </div>
            <TimeOverrideBar
              timestamp={timestamp}
              onChange={handleTimestampChange}
              error={timeError}
              label="Arrived at Stop Time"
            />
            <input
              type="text"
              className="text-input"
              placeholder="Optional note (e.g. crowded stop, raining)..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {renderStopPicker((stop) => {
              if (!timeError) {
                props.onCommitReachedStop(config.eventId, stop, timestamp, note);
              }
            })}
          </>
        )}

        {config.kind === 'boarded' && (
          <>
            <div className="sheet-header">
              <h2 className="sheet-title">Which bus or tram?</h2>
              <button type="button" className="sheet-close" onClick={onClose}>
                Later
              </button>
            </div>
            <TimeOverrideBar
              timestamp={timestamp}
              onChange={handleTimestampChange}
              error={timeError}
              label="Boarded Time"
            />
            <input
              type="text"
              className="text-input"
              placeholder="Optional note (e.g. standing room only)..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {renderLinePicker((line) => {
              if (!timeError) {
                props.onCommitBoarded(config.eventId, line, timestamp, note);
              }
            })}
          </>
        )}

        {config.kind === 'boarded_immediate' && (
          <>
            <div className="sheet-header">
              <h2 className="sheet-title">Boarded Immediately (0s wait)</h2>
              <button type="button" className="sheet-close" onClick={onClose}>
                Later
              </button>
            </div>
            <TimeOverrideBar
              timestamp={timestamp}
              onChange={handleTimestampChange}
              error={timeError}
              label="Boarded Time"
            />
            <div>
              <p className="section-label">
                1. Stop {selectedStop ? `(${selectedStop.name})` : ''}
              </p>
              {renderStopPicker((s) => {
                setSelectedStop(s);
                setNewLineMode(s.mode);
              }, selectedStop?.id)}
            </div>
            <div>
              <p className="section-label">
                2. Line {selectedLine ? `(${selectedLine.name})` : ''}
              </p>
              {renderLinePicker((l) => setSelectedLine(l), selectedLine?.id)}
            </div>
            <input
              type="text"
              className="text-input"
              placeholder="Optional note..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="sheet-sticky-cta">
              <button
                type="button"
                className="action-btn primary-ride"
                disabled={!selectedStop || !selectedLine || Boolean(timeError)}
                onClick={() => {
                  if (selectedStop && selectedLine) {
                    props.onCommitBoardedImmediate(
                      config.reachedEventId,
                      config.boardedEventId,
                      selectedStop,
                      selectedLine,
                      timestamp,
                      note
                    );
                  }
                }}
              >
                Confirm Boarding {selectedLine ? selectedLine.name : ''}
              </button>
            </div>
          </>
        )}

        {config.kind === 'got_off' && (
          <>
            <div className="sheet-header">
              <h2 className="sheet-title">Got Off — Where &amp; What Next?</h2>
              <button type="button" className="sheet-close" onClick={onClose}>
                Later
              </button>
            </div>
            <TimeOverrideBar
              timestamp={timestamp}
              onChange={handleTimestampChange}
              error={timeError}
              label="Got Off Time"
            />
            <div>
              <p className="section-label">1. What are you doing next?</p>
              <div className="segmented cols-3">
                <button
                  type="button"
                  className={`seg-btn ${gotOffNext === 'walking' ? 'active walk' : ''}`}
                  onClick={() => setGotOffNext('walking')}
                >
                  Walk
                </button>
                <button
                  type="button"
                  className={`seg-btn ${gotOffNext === 'waiting' ? 'active wait' : ''}`}
                  onClick={() => setGotOffNext('waiting')}
                >
                  Wait Here
                </button>
                <button
                  type="button"
                  className={`seg-btn ${gotOffNext === 'finish' ? 'active finish' : ''}`}
                  onClick={() => setGotOffNext('finish')}
                >
                  At {config.destination === 'home' ? 'Home' : 'Work'}
                </button>
              </div>
            </div>
            <div>
              <p className="section-label">2. Pick alighting stop</p>
              {renderStopPicker((s) => setSelectedStop(s), selectedStop?.id)}
            </div>
            <input
              type="text"
              className="text-input"
              placeholder="Optional ride / alighting note..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="sheet-sticky-cta">
              <button
                type="button"
                className="action-btn primary-walk"
                disabled={!selectedStop || Boolean(timeError)}
                onClick={() => {
                  if (selectedStop) {
                    props.onCommitGotOff(config.eventId, selectedStop, gotOffNext, timestamp, note);
                  }
                }}
              >
                {selectedStop
                  ? `Confirm: ${selectedStop.name} (${
                      gotOffNext === 'walking'
                        ? 'Walk'
                        : gotOffNext === 'waiting'
                          ? 'Wait Here'
                          : `Reached ${config.destination === 'home' ? 'Home' : 'Work'}`
                    })`
                  : 'Select a stop above'}
              </button>
            </div>
          </>
        )}

        {config.kind === 'pause' && (
          <>
            <div className="sheet-header">
              <h2 className="sheet-title">Pause Commute (Errand)</h2>
              <button type="button" className="sheet-close" onClick={onClose}>
                Skip Note
              </button>
            </div>
            <TimeOverrideBar
              timestamp={timestamp}
              onChange={handleTimestampChange}
              error={timeError}
              label="Pause Start Time"
            />
            <div>
              <p className="section-label">Quick Errand Tag (Optional)</p>
              <div className="chip-grid">
                {PAUSE_PRESET_NOTES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`chip small ${note === preset ? 'selected' : ''}`}
                    onClick={() => setNote(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              className="text-input"
              placeholder="Or type custom pause note (e.g. quick shop on Aungier St)..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button
              type="button"
              className="action-btn primary-pause"
              disabled={Boolean(timeError)}
              onClick={() => props.onCommitPause(config.eventId, timestamp, note)}
            >
              Save Pause
            </button>
          </>
        )}

        {config.kind === 'wait_incident' && (
          <>
            <div className="sheet-header">
              <h2 className="sheet-title">Log Wait Incident</h2>
              <button type="button" className="sheet-close" onClick={onClose}>
                Cancel
              </button>
            </div>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${incidentKind === 'bus_full' ? 'active wait' : ''}`}
                onClick={() => setIncidentKind('bus_full')}
              >
                Bus Full / Drove Past
              </button>
              <button
                type="button"
                className={`seg-btn ${incidentKind === 'ghost_bus' ? 'active wait' : ''}`}
                onClick={() => setIncidentKind('ghost_bus')}
              >
                Cancelled / Ghost
              </button>
            </div>
            <TimeOverrideBar
              timestamp={timestamp}
              onChange={(iso) => setTimestamp(iso)}
              label="Incident Time"
            />
            <div>
              <p className="section-label">Which line? (Optional)</p>
              {renderLinePicker(
                (l) => setSelectedLine((prev) => (prev?.id === l.id ? null : l)),
                selectedLine?.id
              )}
            </div>
            <input
              type="text"
              className="text-input"
              placeholder="Optional note (e.g. disappeared from TFI Live)..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="sheet-sticky-cta">
              <button
                type="button"
                className="action-btn primary-wait"
                onClick={() =>
                  props.onCommitWaitIncident(incidentKind, selectedLine, timestamp, note)
                }
              >
                Log Incident &amp; Keep Waiting
              </button>
            </div>
          </>
        )}

        {config.kind === 'add_note' && (
          <>
            <div className="sheet-header">
              <h2 className="sheet-title">Add Note — {config.stepLabel}</h2>
              <button type="button" className="sheet-close" onClick={onClose}>
                Cancel
              </button>
            </div>
            <textarea
              className="textarea-input"
              autoFocus
              placeholder="e.g. Bus stuck in traffic on Harold's Cross Road..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button
              type="button"
              className="action-btn primary-walk"
              disabled={!note.trim()}
              onClick={() => props.onCommitNote(config.eventId, note)}
            >
              Save Note to Step
            </button>
          </>
        )}
      </div>
    </div>
  );
}
