import { generateId, getLocalTimezone, nowIso } from './time';
import type {
  ActiveState,
  Commute,
  CommuteEvent,
  DerivedState,
  LineRef,
  PlaceType,
  Stop,
  StopRef,
  TransitLine,
  WaitIncidentKind,
} from './types';

function toStopRef(ev: CommuteEvent): StopRef | null {
  if (!ev.stopId && !ev.stopName) return null;
  return {
    id: ev.stopId ?? null,
    name: ev.stopName ?? null,
    mode: ev.stopMode ?? null,
  };
}

function toLineRef(ev: CommuteEvent): LineRef | null {
  if (!ev.lineId && !ev.lineName) return null;
  return {
    id: ev.lineId ?? null,
    name: ev.lineName ?? null,
    mode: ev.lineMode ?? null,
  };
}

export function isEventUntagged(ev: CommuteEvent): boolean {
  switch (ev.type) {
    case 'reached_stop':
    case 'got_off':
      return !ev.stopName;
    case 'boarded':
      return !ev.lineName;
    default:
      return false;
  }
}

export function deriveState(events: CommuteEvent[]): DerivedState {
  let state: ActiveState = 'idle';
  let currentStop: StopRef | null = null;
  let currentLine: LineRef | null = null;
  let currentLegStartedAt: string | null = null;
  let currentLegEventId: string | null = null;
  let pausedFromState: 'walking' | 'waiting' | null = null;
  let pausedAtStop: StopRef | null = null;
  let lastBoardedStop: StopRef | null = null;
  let lastAlightedStop: StopRef | null = null;
  let waitIncidentsInCurrentWait: CommuteEvent[] = [];
  const untaggedEventIds: string[] = [];

  for (const ev of events) {
    if (isEventUntagged(ev)) {
      untaggedEventIds.push(ev.id);
    }

    switch (ev.type) {
      case 'commute_start':
        state = 'walking';
        currentStop = null;
        currentLine = null;
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        waitIncidentsInCurrentWait = [];
        break;

      case 'reached_stop':
        state = 'waiting';
        currentStop = toStopRef(ev);
        currentLine = null;
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        waitIncidentsInCurrentWait = [];
        break;

      case 'boarded':
        state = 'riding';
        if (ev.stopName || ev.stopId) {
          currentStop = toStopRef(ev);
        }
        lastBoardedStop = currentStop;
        currentLine = toLineRef(ev);
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        waitIncidentsInCurrentWait = [];
        break;

      case 'got_off': {
        const alighted = toStopRef(ev);
        lastAlightedStop = alighted;
        currentLine = null;
        waitIncidentsInCurrentWait = [];
        if (ev.nextState === 'waiting') {
          state = 'waiting';
          currentStop = alighted;
        } else {
          state = 'walking';
          currentStop = alighted;
        }
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        break;
      }

      case 'started_walking':
        state = 'walking';
        currentLine = null;
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        waitIncidentsInCurrentWait = [];
        break;

      case 'wait_incident':
        if (state === 'waiting') {
          waitIncidentsInCurrentWait = [...waitIncidentsInCurrentWait, ev];
        }
        break;

      case 'paused':
        pausedFromState = state === 'waiting' ? 'waiting' : 'walking';
        pausedAtStop = state === 'waiting' ? currentStop : null;
        state = 'paused';
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        waitIncidentsInCurrentWait = [];
        break;

      case 'resumed': {
        const target: 'walking' | 'waiting' = ev.nextState ?? pausedFromState ?? 'walking';
        state = target;
        if (target === 'waiting') {
          currentStop = pausedAtStop ?? currentStop;
        }
        pausedFromState = null;
        pausedAtStop = null;
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        waitIncidentsInCurrentWait = [];
        break;
      }

      case 'commute_end':
        state = 'completed';
        currentLine = null;
        currentLegStartedAt = ev.timestamp;
        currentLegEventId = ev.id;
        waitIncidentsInCurrentWait = [];
        break;
    }
  }

  return {
    state,
    currentStop,
    currentLine,
    currentLegStartedAt,
    currentLegEventId,
    pausedFromState,
    pausedAtStop,
    lastBoardedStop,
    lastAlightedStop,
    untaggedEventIds,
    waitIncidentsInCurrentWait,
  };
}

export function createCommute(origin: PlaceType, timestamp = nowIso()): Commute {
  const destination: PlaceType = origin === 'home' ? 'work' : 'home';
  const startEvent: CommuteEvent = {
    id: generateId('ev'),
    timestamp,
    type: 'commute_start',
  };
  return {
    id: generateId('com'),
    origin,
    destination,
    startedAt: timestamp,
    timezone: getLocalTimezone(),
    weather: null,
    tags: [],
    note: '',
    status: 'active',
    events: [startEvent],
  };
}

export function createReachedStopEvent(
  stop?: Stop | null,
  timestamp = nowIso(),
  note?: string
): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'reached_stop',
    stopId: stop?.id ?? null,
    stopName: stop?.name ?? null,
    stopMode: stop?.mode ?? null,
    note: note?.trim() || undefined,
  };
}

export function createBoardedEvent(
  line?: TransitLine | null,
  currentStop?: StopRef | null,
  timestamp = nowIso(),
  note?: string
): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'boarded',
    stopId: currentStop?.id ?? null,
    stopName: currentStop?.name ?? null,
    stopMode: currentStop?.mode ?? null,
    lineId: line?.id ?? null,
    lineName: line?.name ?? null,
    lineMode: line?.mode ?? null,
    note: note?.trim() || undefined,
  };
}

/**
 * Skip-wait (0s wait) transition from WALKING directly to RIDING.
 * Emits a linked pair of `reached_stop` + `boarded` sharing the same timestamp and `batchId`.
 */
export function createBoardedImmediatelyEvents(
  stop?: Stop | null,
  line?: TransitLine | null,
  timestamp = nowIso(),
  note?: string
): [CommuteEvent, CommuteEvent] {
  const batchId = generateId('batch');
  const reached: CommuteEvent = {
    id: generateId('ev'),
    timestamp,
    type: 'reached_stop',
    batchId,
    stopId: stop?.id ?? null,
    stopName: stop?.name ?? null,
    stopMode: stop?.mode ?? null,
  };
  const boarded: CommuteEvent = {
    id: generateId('ev'),
    timestamp,
    type: 'boarded',
    batchId,
    stopId: stop?.id ?? null,
    stopName: stop?.name ?? null,
    stopMode: stop?.mode ?? null,
    lineId: line?.id ?? null,
    lineName: line?.name ?? null,
    lineMode: line?.mode ?? null,
    note: note?.trim() || undefined,
  };
  return [reached, boarded];
}

export function createGotOffEvent(
  stop?: Stop | null,
  nextState: 'walking' | 'waiting' = 'walking',
  timestamp = nowIso(),
  note?: string
): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'got_off',
    stopId: stop?.id ?? null,
    stopName: stop?.name ?? null,
    stopMode: stop?.mode ?? null,
    nextState,
    note: note?.trim() || undefined,
  };
}

export function createGotOffAndEndEvents(
  stop?: Stop | null,
  timestamp = nowIso(),
  note?: string
): [CommuteEvent, CommuteEvent] {
  const batchId = generateId('batch');
  const gotOff: CommuteEvent = {
    id: generateId('ev'),
    timestamp,
    type: 'got_off',
    batchId,
    stopId: stop?.id ?? null,
    stopName: stop?.name ?? null,
    stopMode: stop?.mode ?? null,
    nextState: 'walking',
    note: note?.trim() || undefined,
  };
  const end: CommuteEvent = {
    id: generateId('ev'),
    timestamp,
    type: 'commute_end',
    batchId,
  };
  return [gotOff, end];
}

export function createWalkAwayEvent(
  fromStop?: StopRef | null,
  timestamp = nowIso(),
  note?: string
): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'started_walking',
    stopId: fromStop?.id ?? null,
    stopName: fromStop?.name ?? null,
    stopMode: fromStop?.mode ?? null,
    note: note?.trim() || undefined,
  };
}

export function createWaitIncidentEvent(
  incidentKind: WaitIncidentKind,
  currentStop?: StopRef | null,
  line?: TransitLine | null,
  timestamp = nowIso(),
  note?: string
): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'wait_incident',
    incidentKind,
    stopId: currentStop?.id ?? null,
    stopName: currentStop?.name ?? null,
    stopMode: currentStop?.mode ?? null,
    lineId: line?.id ?? null,
    lineName: line?.name ?? null,
    lineMode: line?.mode ?? null,
    note: note?.trim() || undefined,
  };
}

export function createPauseEvent(
  currentStop?: StopRef | null,
  timestamp = nowIso(),
  note?: string
): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'paused',
    stopId: currentStop?.id ?? null,
    stopName: currentStop?.name ?? null,
    stopMode: currentStop?.mode ?? null,
    note: note?.trim() || undefined,
  };
}

export function createResumeEvent(
  resumeState: 'walking' | 'waiting',
  resumeStop?: StopRef | null,
  timestamp = nowIso(),
  note?: string
): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'resumed',
    nextState: resumeState,
    stopId: resumeState === 'waiting' ? resumeStop?.id ?? null : null,
    stopName: resumeState === 'waiting' ? resumeStop?.name ?? null : null,
    stopMode: resumeState === 'waiting' ? resumeStop?.mode ?? null : null,
    note: note?.trim() || undefined,
  };
}

export function createEndEvent(timestamp = nowIso(), note?: string): CommuteEvent {
  return {
    id: generateId('ev'),
    timestamp,
    type: 'commute_end',
    note: note?.trim() || undefined,
  };
}

/**
 * Pops the last event (or linked batch of events) from a commute, keeping `commute_start`.
 */
export function undoLastEvent(commute: Commute): Commute {
  if (commute.events.length <= 1) return commute;
  const last = commute.events[commute.events.length - 1];
  let nextEvents: CommuteEvent[];
  if (last.batchId) {
    nextEvents = commute.events.filter((e) => e.batchId !== last.batchId);
  } else {
    nextEvents = commute.events.slice(0, -1);
  }
  if (nextEvents.length === 0) {
    nextEvents = [commute.events[0]];
  }
  return syncCommuteBounds({ ...commute, events: nextEvents });
}

export function validateEventTimestamp(
  events: CommuteEvent[],
  eventId: string,
  newTimestamp: string
): { valid: boolean; reason?: string } {
  const newMs = new Date(newTimestamp).getTime();
  if (Number.isNaN(newMs)) {
    return { valid: false, reason: 'Invalid time format.' };
  }

  const target = events.find((e) => e.id === eventId);
  if (!target) return { valid: false, reason: 'Event not found.' };

  // Find indices belonging to this event (or its batch)
  const indices: number[] = [];
  events.forEach((e, idx) => {
    if (e.id === eventId || (target.batchId && e.batchId === target.batchId)) {
      indices.push(idx);
    }
  });
  const firstIdx = indices[0];
  const lastIdx = indices[indices.length - 1];

  if (firstIdx > 0) {
    const prevMs = new Date(events[firstIdx - 1].timestamp).getTime();
    if (newMs < prevMs) {
      return {
        valid: false,
        reason: 'Time cannot be earlier than the previous step.',
      };
    }
  }
  if (lastIdx < events.length - 1) {
    const nextMs = new Date(events[lastIdx + 1].timestamp).getTime();
    if (newMs > nextMs) {
      return {
        valid: false,
        reason: 'Time cannot be later than the next step.',
      };
    }
  }
  return { valid: true };
}

export function updateEventInCommute(
  commute: Commute,
  eventId: string,
  patch: Partial<CommuteEvent>
): Commute {
  const target = commute.events.find((e) => e.id === eventId);
  if (!target) return commute;

  const nextEvents = commute.events.map((ev) => {
    if (ev.id === eventId) {
      return { ...ev, ...patch };
    }
    // Keep batched events' timestamps and stop metadata synchronized
    if (target.batchId && ev.batchId === target.batchId) {
      const batchPatch: Partial<CommuteEvent> = {};
      if (patch.timestamp !== undefined) {
        batchPatch.timestamp = patch.timestamp;
      }
      if (
        patch.stopId !== undefined ||
        patch.stopName !== undefined ||
        patch.stopMode !== undefined
      ) {
        if (ev.type === 'reached_stop' || ev.type === 'boarded' || ev.type === 'got_off') {
          batchPatch.stopId = patch.stopId;
          batchPatch.stopName = patch.stopName;
          batchPatch.stopMode = patch.stopMode;
        }
      }
      return { ...ev, ...batchPatch };
    }
    return ev;
  });

  return syncCommuteBounds({ ...commute, events: nextEvents });
}

export function deleteEventFromCommute(commute: Commute, eventId: string): Commute {
  const target = commute.events.find((e) => e.id === eventId);
  if (!target || target.type === 'commute_start') return commute;

  const nextEvents = target.batchId
    ? commute.events.filter((e) => e.batchId !== target.batchId)
    : commute.events.filter((e) => e.id !== eventId);

  return syncCommuteBounds({ ...commute, events: nextEvents });
}

export function appendNoteToEvent(commute: Commute, eventId: string, extraNote: string): Commute {
  const trimmed = extraNote.trim();
  if (!trimmed) return commute;
  const target = commute.events.find((e) => e.id === eventId);
  if (!target) return commute;
  const combined = target.note ? `${target.note} | ${trimmed}` : trimmed;
  return updateEventInCommute(commute, eventId, { note: combined });
}

export function syncCommuteBounds(commute: Commute): Commute {
  const first = commute.events[0];
  const endEvent = [...commute.events].reverse().find((e) => e.type === 'commute_end');
  return {
    ...commute,
    startedAt: first ? first.timestamp : commute.startedAt,
    endedAt: endEvent ? endEvent.timestamp : undefined,
    status: endEvent ? 'completed' : commute.status === 'discarded' ? 'discarded' : 'active',
  };
}
