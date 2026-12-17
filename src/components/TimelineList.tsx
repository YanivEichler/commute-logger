import { isEventUntagged } from '../core/stateMachine';
import { formatLocalTime } from '../core/time';
import type { Commute, CommuteEvent } from '../core/types';

interface TimelineListProps {
  commute: Commute;
  onSelectEvent: (event: CommuteEvent) => void;
}

export function describeEvent(ev: CommuteEvent, commute: Commute): { title: string; badge?: 'bus' | 'tram' } {
  const originLabel = commute.origin === 'home' ? 'Home' : 'Work';
  const destLabel = commute.destination === 'home' ? 'Home' : 'Work';

  switch (ev.type) {
    case 'commute_start':
      return { title: `Left ${originLabel} (Walking)` };
    case 'reached_stop':
      return {
        title: ev.stopName ? `Reached ${ev.stopName}` : 'Reached stop (untagged)',
        badge: ev.stopMode ?? undefined,
      };
    case 'boarded':
      return {
        title: ev.lineName ? `Boarded ${ev.lineName}` : 'Boarded (untagged)',
        badge: ev.lineMode ?? ev.stopMode ?? undefined,
      };
    case 'got_off': {
      const next = ev.nextState === 'waiting' ? ' -> Wait here' : ' -> Walk';
      return {
        title: ev.stopName ? `Got off at ${ev.stopName}${next}` : `Got off (untagged)${next}`,
        badge: ev.stopMode ?? undefined,
      };
    }
    case 'started_walking':
      return {
        title: ev.stopName ? `Walked away from ${ev.stopName}` : 'Walked away (changed plan)',
        badge: ev.stopMode ?? undefined,
      };
    case 'wait_incident': {
      const kind = ev.incidentKind === 'bus_full' ? 'Bus full / drove past' : 'Cancelled / ghost';
      const lineStr = ev.lineName ? ` (${ev.lineName})` : '';
      return {
        title: `Incident: ${kind}${lineStr}`,
        badge: ev.lineMode ?? ev.stopMode ?? undefined,
      };
    }
    case 'paused':
      return { title: 'Paused (Errand)' };
    case 'resumed':
      return {
        title:
          ev.nextState === 'waiting'
            ? `Resumed waiting${ev.stopName ? ` at ${ev.stopName}` : ''}`
            : 'Resumed walking',
        badge: ev.nextState === 'waiting' ? ev.stopMode ?? undefined : undefined,
      };
    case 'commute_end':
      return { title: `Reached ${destLabel}` };
  }
}

export function TimelineList({ commute, onSelectEvent }: TimelineListProps) {
  return (
    <div className="timeline-list">
      {commute.events.map((ev) => {
        const { title, badge } = describeEvent(ev, commute);
        const untagged = isEventUntagged(ev);
        return (
          <button
            key={ev.id}
            type="button"
            className="timeline-item"
            onClick={() => onSelectEvent(ev)}
          >
            <span className="timeline-time tabular">{formatLocalTime(ev.timestamp, true)}</span>
            <div className="timeline-body">
              <div className="timeline-title">
                <span>{title}</span>
                {badge && <span className={`mode-badge ${badge}`}>{badge}</span>}
              </div>
              {untagged && <div className="timeline-untagged">Tap to pick stop / line</div>}
              {ev.note && <div className="timeline-note">&ldquo;{ev.note}&rdquo;</div>}
            </div>
            <span className="timeline-edit-hint">Edit</span>
          </button>
        );
      })}
    </div>
  );
}
