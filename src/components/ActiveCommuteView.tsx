import { useEffect, useMemo, useState } from 'react';
import { computeCommuteSummary, deriveLegs } from '../core/deriveLegs';
import { deriveState } from '../core/stateMachine';
import {
  diffSec,
  formatCommuteHeadline,
  formatDateFriendly,
  formatDurationClock,
  formatDurationHuman,
  formatLocalTime,
} from '../core/time';
import type { Commute, CommuteEvent, PlaceType, WaitIncidentKind } from '../core/types';
import { TimelineList } from './TimelineList';

interface ActiveCommuteViewProps {
  activeCommute: Commute | null;
  lastCompletedCommute: Commute | null;
  onStartCommute: (origin: PlaceType) => void;
  onReachedStop: () => void;
  onBoardedImmediately: () => void;
  onBoarded: () => void;
  onWalkAway: () => void;
  onGotOff: () => void;
  onPause: () => void;
  onResume: () => void;
  onLogWaitIncident: (kind: WaitIncidentKind) => void;
  onAddNoteToCurrentStep: (eventId: string, stepLabel: string) => void;
  onFinishCommute: () => void;
  onUndo: () => void;
  onDiscardCommute: () => void;
  onEditEvent: (event: CommuteEvent) => void;
  onInspectCompleted: (commute: Commute) => void;
}

export function ActiveCommuteView({
  activeCommute,
  lastCompletedCommute,
  onStartCommute,
  onReachedStop,
  onBoardedImmediately,
  onBoarded,
  onWalkAway,
  onGotOff,
  onPause,
  onResume,
  onLogWaitIncident,
  onAddNoteToCurrentStep,
  onFinishCommute,
  onUndo,
  onDiscardCommute,
  onEditEvent,
  onInspectCompleted,
}: ActiveCommuteViewProps) {
  const [nowIso, setNowIso] = useState(() => new Date().toISOString());
  const [timelineExpanded, setTimelineExpanded] = useState(false);

  useEffect(() => {
    if (!activeCommute) return;
    setNowIso(new Date().toISOString());
    const id = window.setInterval(() => setNowIso(new Date().toISOString()), 1000);
    return () => window.clearInterval(id);
  }, [activeCommute]);

  const derived = useMemo(
    () => (activeCommute ? deriveState(activeCommute.events) : null),
    [activeCommute]
  );

  const liveSummary = useMemo(() => {
    if (!activeCommute) return null;
    const legs = deriveLegs(activeCommute, nowIso);
    return computeCommuteSummary(activeCommute, legs, nowIso);
  }, [activeCommute, nowIso]);

  if (!activeCommute || !derived || !liveSummary) {
    const lastSummary = lastCompletedCommute
      ? computeCommuteSummary(lastCompletedCommute, deriveLegs(lastCompletedCommute))
      : null;

    return (
      <div className="idle-hero">
        <p className="idle-subtitle">
          Tap a direction the moment you step out the door. Every transition captures the exact time
          first so you can tag stops and lines calmly afterward.
        </p>

        <button
          type="button"
          className="start-btn home-work"
          onClick={() => onStartCommute('home')}
        >
          <div>
            <span className="start-btn-title">Home -&gt; Work</span>
            <span className="start-btn-sub">Leave Home · Start Walking</span>
          </div>
          <span className="start-btn-arrow">-&gt;</span>
        </button>

        <button
          type="button"
          className="start-btn work-home"
          onClick={() => onStartCommute('work')}
        >
          <div>
            <span className="start-btn-title">Work -&gt; Home</span>
            <span className="start-btn-sub">Leave Work · Start Walking</span>
          </div>
          <span className="start-btn-arrow">-&gt;</span>
        </button>

        {lastCompletedCommute && lastSummary && (
          <div style={{ marginTop: 10 }}>
            <p className="section-label">Last Commute</p>
            <button
              type="button"
              className="history-card"
              onClick={() => onInspectCompleted(lastCompletedCommute)}
            >
              <div className="history-row-top">
                <span className="history-dir">
                  {lastCompletedCommute.origin === 'home' ? 'Home -> Work' : 'Work -> Home'}
                </span>
                <span className="history-date">
                  {formatDateFriendly(lastCompletedCommute.startedAt)} ·{' '}
                  {formatLocalTime(lastCompletedCommute.startedAt, false)}
                </span>
              </div>
              <div className="history-headline">{formatCommuteHeadline(lastSummary)}</div>
            </button>
          </div>
        )}
      </div>
    );
  }

  const destLabel = activeCommute.destination === 'home' ? 'Home' : 'Work';
  const dirLabel = activeCommute.origin === 'home' ? 'Home -> Work' : 'Work -> Home';
  const legElapsedSec = derived.currentLegStartedAt
    ? diffSec(derived.currentLegStartedAt, nowIso)
    : 0;
  const isOverThreeHours = liveSummary.totalElapsedSec > 3 * 3600;

  const firstUntagged =
    derived.untaggedEventIds.length > 0
      ? activeCommute.events.find((e) => e.id === derived.untaggedEventIds[0]) ?? null
      : null;

  const currentStepLabel =
    derived.state === 'walking'
      ? 'Walking'
      : derived.state === 'waiting'
        ? `Waiting at ${derived.currentStop?.name ?? 'Stop'}`
        : derived.state === 'riding'
          ? `Riding ${derived.currentLine?.name ?? 'Transit'}`
          : 'Paused (Errand)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
      {/* Forgotten commute > 3h guard */}
      {isOverThreeHours && (
        <div className="banner banner-danger">
          <span>Running over 3h. Forgot to end?</span>
          <button type="button" className="banner-btn" onClick={onFinishCommute}>
            End &amp; Backdate
          </button>
        </div>
      )}

      {/* Missing tag reminder */}
      {firstUntagged && (
        <div className="banner banner-warn">
          <span>
            {derived.untaggedEventIds.length} step(s) missing stop/line tag (time saved)
          </span>
          <button
            type="button"
            className="banner-btn"
            onClick={() => onEditEvent(firstUntagged)}
          >
            Tag Now
          </button>
        </div>
      )}

      {/* Live Status Card */}
      <div className={`status-card state-${derived.state}`}>
        <div className="status-top-row">
          <span className={`state-badge ${derived.state}`}>{derived.state}</span>
          <span className="direction-chip">{dirLabel}</span>
        </div>

        <div className="status-context">
          {derived.state === 'walking' && (
            <span>
              {derived.currentStop?.name
                ? `Walking from ${derived.currentStop.name}`
                : `Walking from ${activeCommute.origin === 'home' ? 'Home' : 'Work'}`}
            </span>
          )}
          {derived.state === 'waiting' && (
            <>
              <span>At {derived.currentStop?.name ?? 'Untagged Stop'}</span>
              {derived.currentStop?.mode && (
                <span className={`mode-badge ${derived.currentStop.mode}`}>
                  {derived.currentStop.mode}
                </span>
              )}
            </>
          )}
          {derived.state === 'riding' && (
            <>
              <span>On {derived.currentLine?.name ?? 'Untagged Line'}</span>
              {derived.currentLine?.mode && (
                <span className={`mode-badge ${derived.currentLine.mode}`}>
                  {derived.currentLine.mode}
                </span>
              )}
            </>
          )}
          {derived.state === 'paused' && (
            <span>
              Errand pause · Resumes{' '}
              {derived.pausedFromState === 'waiting'
                ? `waiting at ${derived.pausedAtStop?.name ?? 'stop'}`
                : 'walking'}
            </span>
          )}
        </div>

        <div className="leg-clock tabular">{formatDurationClock(legElapsedSec)}</div>

        {derived.state === 'waiting' && derived.waitIncidentsInCurrentWait.length > 0 && (
          <div style={{ fontSize: '0.8rem', color: '#fda4af', fontWeight: 600 }}>
            {derived.waitIncidentsInCurrentWait.length} incident(s) logged during this wait
          </div>
        )}

        <div className="totals-strip tabular">
          <span>
            Total <strong>{formatDurationHuman(liveSummary.totalElapsedSec)}</strong>
          </span>
          {liveSummary.pauseDurationSec > 0 && (
            <span>
              · Pause <strong>{formatDurationHuman(liveSummary.pauseDurationSec)}</strong>
            </span>
          )}
          <span>
            · Net <strong>{formatDurationHuman(liveSummary.netCommuteSec)}</strong>
          </span>
        </div>

        <div className="quick-util-row">
          {derived.currentLegEventId && (
            <button
              type="button"
              className="util-pill"
              onClick={() => onAddNoteToCurrentStep(derived.currentLegEventId!, currentStepLabel)}
            >
              + Add Note
            </button>
          )}
          <button
            type="button"
            className="util-pill"
            disabled={activeCommute.events.length <= 1}
            onClick={onUndo}
          >
            Undo Last
          </button>
          <button
            type="button"
            className="util-pill danger"
            onClick={() => {
              if (window.confirm('Discard this in-progress commute?')) {
                onDiscardCommute();
              }
            }}
          >
            Discard
          </button>
        </div>
      </div>

      {/* Collapsible Live Timeline */}
      <div className="timeline-box">
        <button
          type="button"
          className="timeline-toggle"
          onClick={() => setTimelineExpanded((prev) => !prev)}
        >
          <span>
            Timeline ({activeCommute.events.length}{' '}
            {activeCommute.events.length === 1 ? 'step' : 'steps'} — tap any to edit)
          </span>
          <span>{timelineExpanded ? 'Hide' : 'Show'}</span>
        </button>
        {timelineExpanded && (
          <TimelineList commute={activeCommute} onSelectEvent={onEditEvent} />
        )}
      </div>

      {/* Bottom Thumb-Zone Action Deck */}
      <div className="action-deck">
        {derived.state === 'walking' && (
          <>
            <button type="button" className="action-btn primary-walk" onClick={onReachedStop}>
              Reached Stop &amp; Wait
            </button>
            <button type="button" className="action-btn secondary" onClick={onBoardedImmediately}>
              Boarded Immediately (0s wait)
            </button>
            <div className="action-row-2">
              <button type="button" className="action-btn pause-outline" onClick={onPause}>
                Pause (Errand)
              </button>
              <button type="button" className="action-btn finish" onClick={onFinishCommute}>
                Reached {destLabel}
              </button>
            </div>
          </>
        )}

        {derived.state === 'waiting' && (
          <>
            <button type="button" className="action-btn primary-wait" onClick={onBoarded}>
              Boarded Bus / Tram
            </button>
            <button type="button" className="action-btn secondary" onClick={onWalkAway}>
              Walk Away (Changed Plan)
            </button>
            <div className="action-row-2">
              <button
                type="button"
                className="action-btn incident"
                onClick={() => onLogWaitIncident('bus_full')}
              >
                Bus Full / Passed
              </button>
              <button
                type="button"
                className="action-btn incident"
                onClick={() => onLogWaitIncident('ghost_bus')}
              >
                Cancelled / Ghost
              </button>
            </div>
            <div className="action-row-2">
              <button type="button" className="action-btn pause-outline" onClick={onPause}>
                Pause (Errand)
              </button>
              <button type="button" className="action-btn finish" onClick={onFinishCommute}>
                Reached {destLabel}
              </button>
            </div>
          </>
        )}

        {derived.state === 'riding' && (
          <>
            <button type="button" className="action-btn primary-ride" onClick={onGotOff}>
              Got Off
            </button>
            {derived.currentLegEventId && (
              <button
                type="button"
                className="action-btn secondary"
                onClick={() =>
                  onAddNoteToCurrentStep(derived.currentLegEventId!, currentStepLabel)
                }
              >
                + Log Traffic / Ride Note
              </button>
            )}
          </>
        )}

        {derived.state === 'paused' && (
          <>
            <button type="button" className="action-btn primary-pause" onClick={onResume}>
              {derived.pausedFromState === 'waiting'
                ? `Resume Waiting${derived.pausedAtStop?.name ? ` (${derived.pausedAtStop.name})` : ''}`
                : 'Resume Walking'}
            </button>
            <button type="button" className="action-btn finish" onClick={onFinishCommute}>
              End Commute ({destLabel})
            </button>
          </>
        )}
      </div>
    </div>
  );
}
