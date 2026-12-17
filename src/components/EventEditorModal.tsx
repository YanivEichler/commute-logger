import { useState } from 'react';
import { validateEventTimestamp } from '../core/stateMachine';
import type { Commute, CommuteEvent, Stop, TransitLine, WaitIncidentKind } from '../core/types';
import { describeEvent } from './TimelineList';
import { TimeOverrideBar } from './TimeOverrideBar';

interface EventEditorModalProps {
  commute: Commute;
  event: CommuteEvent;
  stops: Stop[];
  lines: TransitLine[];
  onSave: (eventId: string, patch: Partial<CommuteEvent>) => void;
  onDelete: (eventId: string) => void;
  onClose: () => void;
}

export function EventEditorModal({
  commute,
  event,
  stops,
  lines,
  onSave,
  onDelete,
  onClose,
}: EventEditorModalProps) {
  const [timestamp, setTimestamp] = useState(event.timestamp);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [stopId, setStopId] = useState(event.stopId ?? '');
  const [lineId, setLineId] = useState(event.lineId ?? '');
  const [nextState, setNextState] = useState<'walking' | 'waiting'>(event.nextState ?? 'walking');
  const [incidentKind, setIncidentKind] = useState<WaitIncidentKind>(
    event.incidentKind ?? 'bus_full'
  );
  const [note, setNote] = useState(event.note ?? '');

  const showStop =
    event.type === 'reached_stop' ||
    event.type === 'got_off' ||
    event.type === 'boarded' ||
    event.type === 'started_walking';
  const showLine = event.type === 'boarded' || event.type === 'wait_incident';
  const showNextState = event.type === 'got_off' || event.type === 'resumed';
  const showIncidentKind = event.type === 'wait_incident';
  const canDelete = event.type !== 'commute_start';

  const { title } = describeEvent(event, commute);

  const handleTimeChange = (newIso: string) => {
    setTimestamp(newIso);
    const check = validateEventTimestamp(commute.events, event.id, newIso);
    setTimeError(check.valid ? null : check.reason ?? 'Invalid time');
  };

  const handleSave = () => {
    if (timeError) return;
    const patch: Partial<CommuteEvent> = {
      timestamp,
      note: note.trim() || undefined,
    };

    if (showStop) {
      const chosenStop = stops.find((s) => s.id === stopId);
      if (chosenStop) {
        patch.stopId = chosenStop.id;
        patch.stopName = chosenStop.name;
        patch.stopMode = chosenStop.mode;
      } else if (!stopId) {
        patch.stopId = null;
        patch.stopName = null;
        patch.stopMode = null;
      }
    }

    if (showLine) {
      const chosenLine = lines.find((l) => l.id === lineId);
      if (chosenLine) {
        patch.lineId = chosenLine.id;
        patch.lineName = chosenLine.name;
        patch.lineMode = chosenLine.mode;
      } else if (!lineId) {
        patch.lineId = null;
        patch.lineName = null;
        patch.lineMode = null;
      }
    }

    if (showNextState) {
      patch.nextState = nextState;
    }

    if (showIncidentKind) {
      patch.incidentKind = incidentKind;
    }

    onSave(event.id, patch);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <h2 className="sheet-title">Edit Step</h2>
          <button type="button" className="sheet-close" onClick={onClose}>
            Cancel
          </button>
        </div>

        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>{title}</p>

        <TimeOverrideBar
          timestamp={timestamp}
          onChange={handleTimeChange}
          error={timeError}
          label="Timestamp"
        />

        {showStop && (
          <div>
            <p className="section-label">Stop</p>
            <select
              className="text-input"
              value={stopId}
              onChange={(e) => setStopId(e.target.value)}
            >
              <option value="">-- None / Untagged --</option>
              {stops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.mode.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
        )}

        {showLine && (
          <div>
            <p className="section-label">Line</p>
            <select
              className="text-input"
              value={lineId}
              onChange={(e) => setLineId(e.target.value)}
            >
              <option value="">-- None / Untagged --</option>
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.mode.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
        )}

        {showNextState && (
          <div>
            <p className="section-label">Next Activity</p>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${nextState === 'walking' ? 'active walk' : ''}`}
                onClick={() => setNextState('walking')}
              >
                Walking
              </button>
              <button
                type="button"
                className={`seg-btn ${nextState === 'waiting' ? 'active wait' : ''}`}
                onClick={() => setNextState('waiting')}
              >
                Waiting at Stop
              </button>
            </div>
          </div>
        )}

        {showIncidentKind && (
          <div>
            <p className="section-label">Incident Type</p>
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
          </div>
        )}

        <div>
          <p className="section-label">Note</p>
          <textarea
            className="textarea-input"
            placeholder="Add any detail about this step..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <button
          type="button"
          className="action-btn primary-walk"
          disabled={Boolean(timeError)}
          onClick={handleSave}
        >
          Save Changes
        </button>

        {canDelete && (
          <button
            type="button"
            className="action-btn incident"
            onClick={() => {
              if (window.confirm('Delete this step from the commute log?')) {
                onDelete(event.id);
              }
            }}
          >
            Delete Step
          </button>
        )}
      </div>
    </div>
  );
}
