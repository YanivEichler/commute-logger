import { describe, expect, it } from 'vitest';
import { computeCommuteSummary, deriveLegs } from '../deriveLegs';
import { SEED_LINES, SEED_STOPS } from '../seedData';
import {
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
  deriveState,
  syncCommuteBounds,
} from '../stateMachine';
import { formatCommuteHeadline } from '../time';

const stopById = (id: string) => SEED_STOPS.find((s) => s.id === id)!;
const lineById = (id: string) => SEED_LINES.find((l) => l.id === id)!;
const t = (hhmmss: string) => `2026-12-15T${hhmmss}.000Z`;

describe('deriveLegs & computeCommuteSummary', () => {
  it('computes total, pause, and net durations accurately (Example 3 errand pause)', () => {
    let c = createCommute('work', t('17:00:00'));
    // Walk 5m to Spencer Place tram
    c.events.push(createReachedStopEvent(stopById('stop_spencer_place_tram'), t('17:05:00')));
    // Wait 3m, board Red Line
    c.events.push(
      createBoardedEvent(lineById('line_red_tram'), deriveState(c.events).currentStop, t('17:08:00'))
    );
    // Ride 10m to Abbey St
    c.events.push(createGotOffEvent(stopById('stop_abbey_street_tram'), 'walking', t('17:18:00')));
    // Walk 4m to O'Connell St
    c.events.push(createReachedStopEvent(stopById('stop_oconnell_street_bus'), t('17:22:00')));
    // Wait 5m, board 16
    c.events.push(
      createBoardedEvent(lineById('line_16_bus'), deriveState(c.events).currentStop, t('17:27:00'))
    );
    // Ride 6m to Aungier St
    c.events.push(createGotOffEvent(stopById('stop_aungier_street_bus'), 'walking', t('17:33:00')));
    // Walk 2m, then PAUSE for 48m (errand)
    c.events.push(createPauseEvent(null, t('17:35:00'), 'Errand at shop'));
    c.events.push(createResumeEvent('walking', null, t('18:23:00')));
    // Walk 2m to Cuffe St
    c.events.push(createReachedStopEvent(stopById('stop_cuffe_street_bus'), t('18:25:00')));
    // Wait 2m, board F3
    c.events.push(
      createBoardedEvent(
        lineById('line_f3_bus'),
        deriveState(c.events).currentStop,
        t('18:27:00'),
        'stuck in traffic on harolds cross road'
      )
    );
    // Ride 6m to Mount Argus Mill
    c.events.push(createGotOffEvent(stopById('stop_mount_argus_mill_bus'), 'walking', t('18:33:00')));
    // Walk 2m home -> total 1h35m (5700s), pause 48m (2880s), net 47m (2820s)
    c.events.push(createEndEvent(t('18:35:00')));
    c = syncCommuteBounds(c);

    const legs = deriveLegs(c);
    const summary = computeCommuteSummary(c, legs);

    expect(summary.totalElapsedSec).toBe(5700); // 1h 35m
    expect(summary.pauseDurationSec).toBe(2880); // 48m
    expect(summary.netCommuteSec).toBe(2820); // 47m
    expect(summary.totalWalkSec + summary.totalWaitSec + summary.totalRideSec).toBe(2820);
    expect(summary.numRides).toBe(3);
    expect(summary.numTransfers).toBe(2);
    expect(formatCommuteHeadline(summary)).toBe('Total 1h 35m (incl. 48m pause) · Net 47m');

    const pauseLeg = legs.find((l) => l.legType === 'pause')!;
    expect(pauseLeg.durationSec).toBe(2880);
    expect(pauseLeg.note).toBe('Errand at shop');

    const f3Leg = legs.find((l) => l.lineName === 'F3')!;
    expect(f3Leg.note).toBe('stuck in traffic on harolds cross road');
  });

  it('tracks zero-wait boarding, same-stop transfer, changed_plan wait, and incidents', () => {
    let c = createCommute('home', t('08:00:00'));
    // Walk 4m -> Boarded Immediately (0s wait)
    c.events.push(
      ...createBoardedImmediatelyEvents(
        stopById('stop_mount_argus_mill_bus'),
        lineById('line_f1_bus'),
        t('08:04:00')
      )
    );
    // Ride 10m -> Got Off at Kevin St and Wait Here (same-stop transfer)
    c.events.push(createGotOffEvent(stopById('stop_kevin_street_bus'), 'waiting', t('08:14:00')));
    // Wait incident: bus full + ghost bus, then walk away (changed plan)
    const waitStop = deriveState(c.events).currentStop;
    c.events.push(createWaitIncidentEvent('bus_full', waitStop, lineById('line_151_bus'), t('08:17:00')));
    c.events.push(createWaitIncidentEvent('ghost_bus', waitStop, lineById('line_151_bus'), t('08:20:00')));
    c.events.push(createWalkAwayEvent(waitStop, t('08:22:00')));
    // Walk 3m -> Reach St Patricks -> Wait 2m -> Board 151 -> Got off & immediately End
    c.events.push(createReachedStopEvent(stopById('stop_st_patricks_bus'), t('08:25:00')));
    c.events.push(
      createBoardedEvent(lineById('line_151_bus'), deriveState(c.events).currentStop, t('08:27:00'))
    );
    c.events.push(...createGotOffAndEndEvents(stopById('stop_spencer_place_bus'), t('08:40:00')));
    c = syncCommuteBounds(c);

    const legs = deriveLegs(c);
    const summary = computeCommuteSummary(c, legs);

    // Legs: walk(4m), wait(0s, zeroWait), ride(10m), wait(8m, changed_plan, 2 incidents), walk(3m), wait(2m), ride(13m)
    expect(legs.map((l) => l.legType)).toEqual([
      'walk',
      'wait',
      'ride',
      'wait',
      'walk',
      'wait',
      'ride',
    ]);
    expect(legs[1].zeroWait).toBe(true);
    expect(legs[1].durationSec).toBe(0);
    expect(legs[1].waitOutcome).toBe('boarded');

    expect(legs[3].waitOutcome).toBe('changed_plan');
    expect(legs[3].waitIncidentsCount).toBe(2);
    expect(legs[3].waitIncidents).toEqual(['bus_full', 'ghost_bus']);

    expect(summary.abandonedWaits).toBe(1);
    expect(summary.incidentsCount).toBe(2);
    expect(summary.totalElapsedSec).toBe(2400);
    expect(summary.netCommuteSec).toBe(2400);
  });

  it('tracks pause during waiting and resumes waiting at same stop', () => {
    let c = createCommute('home', t('08:00:00'));
    c.events.push(createReachedStopEvent(stopById('stop_oconnell_street_bus'), t('08:05:00')));
    const stop = deriveState(c.events).currentStop;
    c.events.push(createPauseEvent(stop, t('08:08:00'), 'Coffee'));
    c.events.push(createResumeEvent('waiting', stop, t('08:13:00')));
    c.events.push(createBoardedEvent(lineById('line_f1_bus'), stop, t('08:15:00')));
    c.events.push(...createGotOffAndEndEvents(stopById('stop_spencer_place_bus'), t('08:25:00')));
    c = syncCommuteBounds(c);

    const legs = deriveLegs(c);
    expect(legs.map((l) => l.legType)).toEqual(['walk', 'wait', 'pause', 'wait', 'ride']);
    expect(legs[1].waitOutcome).toBe('paused');
    expect(legs[1].durationSec).toBe(180);
    expect(legs[2].durationSec).toBe(300);
    expect(legs[3].fromStopName).toBe("O'Connell Street");
    expect(legs[3].waitOutcome).toBe('boarded');
    expect(legs[3].durationSec).toBe(120);
  });
});
