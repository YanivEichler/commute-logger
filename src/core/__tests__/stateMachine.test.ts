import { describe, expect, it } from 'vitest';
import {
  appendNoteToEvent,
  createBoardedEvent,
  createBoardedImmediatelyEvents,
  createCommute,
  createEndEvent,
  createGotOffAndEndEvents,
  createGotOffEvent,
  createPauseEvent,
  createReachedStopEvent,
  createResumeEvent,
  createWaitIncidentEvent,
  createWalkAwayEvent,
  deleteEventFromCommute,
  deriveState,
  undoLastEvent,
  updateEventInCommute,
  validateEventTimestamp,
} from '../stateMachine';
import { SEED_LINES, SEED_STOPS } from '../seedData';
import type { Commute } from '../types';

const stopById = (id: string) => SEED_STOPS.find((s) => s.id === id)!;
const lineById = (id: string) => SEED_LINES.find((l) => l.id === id)!;

const t = (hhmmss: string) => `2026-12-15T${hhmmss}.000Z`;

describe('stateMachine', () => {
  it('handles Example 1: Home -> Mount Argus Mill (F1) -> Kevin St -> St Patricks (151) -> Spencer Place -> Work', () => {
    let c: Commute = createCommute('home', t('08:00:00'));
    expect(c.destination).toBe('work');
    expect(deriveState(c.events).state).toBe('walking');

    c.events.push(createReachedStopEvent(stopById('stop_mount_argus_mill_bus'), t('08:04:00')));
    let d = deriveState(c.events);
    expect(d.state).toBe('waiting');
    expect(d.currentStop?.name).toBe('Mount Argus Mill');

    c.events.push(createBoardedEvent(lineById('line_f1_bus'), d.currentStop, t('08:09:00')));
    d = deriveState(c.events);
    expect(d.state).toBe('riding');
    expect(d.currentLine?.name).toBe('F1');

    c.events.push(createGotOffEvent(stopById('stop_kevin_street_bus'), 'walking', t('08:21:00')));
    expect(deriveState(c.events).state).toBe('walking');

    c.events.push(createReachedStopEvent(stopById('stop_st_patricks_bus'), t('08:24:00')));
    d = deriveState(c.events);
    expect(d.state).toBe('waiting');

    c.events.push(createBoardedEvent(lineById('line_151_bus'), d.currentStop, t('08:29:00')));
    expect(deriveState(c.events).state).toBe('riding');

    c.events.push(createGotOffEvent(stopById('stop_spencer_place_bus'), 'walking', t('08:44:00')));
    expect(deriveState(c.events).state).toBe('walking');

    c.events.push(createEndEvent(t('08:49:00')));
    expect(deriveState(c.events).state).toBe('completed');
  });

  it('handles Example 2: changed plan mid-wait & mode-disambiguated Spencer Place / St Stephens Green stops', () => {
    const c = createCommute('work', t('17:30:00'));
    expect(c.destination).toBe('home');

    c.events.push(createReachedStopEvent(stopById('stop_spencer_place_tram'), t('17:34:00')));
    let d = deriveState(c.events);
    expect(d.currentStop?.mode).toBe('tram');

    c.events.push(createBoardedEvent(lineById('line_red_tram'), d.currentStop, t('17:37:00')));
    c.events.push(createGotOffEvent(stopById('stop_abbey_street_tram'), 'walking', t('17:45:00')));
    c.events.push(createReachedStopEvent(stopById('stop_oconnell_street_bus'), t('17:48:00')));
    d = deriveState(c.events);
    expect(d.state).toBe('waiting');

    // Changed plan: walk away from O'Connell Street bus stop
    c.events.push(createWalkAwayEvent(d.currentStop, t('17:55:00'), 'Bus delayed 20m'));
    expect(deriveState(c.events).state).toBe('walking');

    c.events.push(createReachedStopEvent(stopById('stop_marlborough_tram'), t('17:58:00')));
    d = deriveState(c.events);
    c.events.push(createBoardedEvent(lineById('line_green_tram'), d.currentStop, t('18:01:00')));
    c.events.push(
      createGotOffEvent(stopById('stop_st_stephens_green_tram'), 'walking', t('18:09:00'))
    );
    c.events.push(createReachedStopEvent(stopById('stop_st_stephens_green_bus'), t('18:12:00')));
    d = deriveState(c.events);
    expect(d.currentStop?.name).toBe("St Stephen's Green");
    expect(d.currentStop?.mode).toBe('bus');

    c.events.push(createBoardedEvent(lineById('line_f2_bus'), d.currentStop, t('18:16:00')));
    c.events.push(
      createGotOffEvent(stopById('stop_mount_argus_mill_bus'), 'walking', t('18:30:00'))
    );
    c.events.push(createEndEvent(t('18:35:00')));
    expect(deriveState(c.events).state).toBe('completed');
  });

  it('automatically resumes previous activity (walking vs waiting at same stop)', () => {
    // Case A: Pause while walking -> resumes walking
    const c1 = createCommute('work', t('17:00:00'));
    c1.events.push(createPauseEvent(null, t('17:10:00'), 'Shop'));
    let d1 = deriveState(c1.events);
    expect(d1.state).toBe('paused');
    expect(d1.pausedFromState).toBe('walking');

    c1.events.push(createResumeEvent(d1.pausedFromState!, d1.pausedAtStop, t('17:30:00')));
    expect(deriveState(c1.events).state).toBe('walking');

    // Case B: Pause while waiting at stop -> resumes waiting at that exact stop
    const c2 = createCommute('home', t('08:00:00'));
    c2.events.push(createReachedStopEvent(stopById('stop_oconnell_street_bus'), t('08:05:00')));
    let d2 = deriveState(c2.events);
    c2.events.push(createPauseEvent(d2.currentStop, t('08:07:00'), 'Coffee'));
    d2 = deriveState(c2.events);
    expect(d2.state).toBe('paused');
    expect(d2.pausedFromState).toBe('waiting');
    expect(d2.pausedAtStop?.name).toBe("O'Connell Street");

    c2.events.push(createResumeEvent(d2.pausedFromState!, d2.pausedAtStop, t('08:12:00')));
    d2 = deriveState(c2.events);
    expect(d2.state).toBe('waiting');
    expect(d2.currentStop?.name).toBe("O'Connell Street");

    // Can still change plan to walking right after resuming wait
    c2.events.push(createWalkAwayEvent(d2.currentStop, t('08:14:00')));
    expect(deriveState(c2.events).state).toBe('walking');
  });

  it('supports skip-wait (0s wait) and skip-walk (same-stop transfer) and batch undo', () => {
    let c = createCommute('home', t('08:00:00'));
    const pair = createBoardedImmediatelyEvents(
      stopById('stop_mount_argus_mill_bus'),
      lineById('line_f1_bus'),
      t('08:04:00')
    );
    c.events.push(...pair);
    let d = deriveState(c.events);
    expect(d.state).toBe('riding');
    expect(d.currentLine?.name).toBe('F1');

    // Undo pops the whole batch back to walking
    c = undoLastEvent(c);
    expect(deriveState(c.events).state).toBe('walking');
    expect(c.events).toHaveLength(1);

    // Re-add and test same-stop transfer (got_off -> waiting)
    c.events.push(...pair);
    c.events.push(createGotOffEvent(stopById('stop_kevin_street_bus'), 'waiting', t('08:15:00')));
    d = deriveState(c.events);
    expect(d.state).toBe('waiting');
    expect(d.currentStop?.name).toBe('Kevin Street');

    // Test got_off directly ending commute
    c.events.push(createBoardedEvent(lineById('line_151_bus'), d.currentStop, t('08:20:00')));
    c.events.push(...createGotOffAndEndEvents(stopById('stop_spencer_place_bus'), t('08:35:00')));
    expect(deriveState(c.events).state).toBe('completed');
  });

  it('logs wait incidents without leaving waiting state and tracks untagged events', () => {
    let c = createCommute('home', t('08:00:00'));
    const untaggedStop = createReachedStopEvent(null, t('08:05:00'));
    c.events.push(untaggedStop);
    expect(deriveState(c.events).untaggedEventIds).toEqual([untaggedStop.id]);

    // Tag it afterward
    c = updateEventInCommute(c, untaggedStop.id, {
      stopId: 'stop_mount_argus_mill_bus',
      stopName: 'Mount Argus Mill',
      stopMode: 'bus',
    });
    expect(deriveState(c.events).untaggedEventIds).toEqual([]);

    const d = deriveState(c.events);
    c.events.push(
      createWaitIncidentEvent('bus_full', d.currentStop, lineById('line_f1_bus'), t('08:08:00'))
    );
    c.events.push(
      createWaitIncidentEvent('ghost_bus', d.currentStop, lineById('line_f2_bus'), t('08:11:00'))
    );
    const d2 = deriveState(c.events);
    expect(d2.state).toBe('waiting');
    expect(d2.waitIncidentsInCurrentWait).toHaveLength(2);
  });

  it('validates chronological timestamps, edits notes, and deletes events cleanly', () => {
    let c = createCommute('home', t('08:00:00'));
    const ev1 = createReachedStopEvent(stopById('stop_mount_argus_mill_bus'), t('08:05:00'));
    const ev2 = createBoardedEvent(lineById('line_f1_bus'), null, t('08:10:00'));
    c.events.push(ev1, ev2);

    // Invalid: earlier than start
    expect(validateEventTimestamp(c.events, ev1.id, t('07:59:00')).valid).toBe(false);
    // Invalid: later than next event
    expect(validateEventTimestamp(c.events, ev1.id, t('08:11:00')).valid).toBe(false);
    // Valid: between neighbors
    expect(validateEventTimestamp(c.events, ev1.id, t('08:06:00')).valid).toBe(true);

    // Append note to active ride
    c = appendNoteToEvent(c, ev2.id, 'bus stuck in traffic on harolds cross road');
    expect(c.events[2].note).toBe('bus stuck in traffic on harolds cross road');

    // Delete middle event
    c = deleteEventFromCommute(c, ev2.id);
    expect(c.events).toHaveLength(2);
    expect(deriveState(c.events).state).toBe('waiting');
  });
});
