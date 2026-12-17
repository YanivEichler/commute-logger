import { describe, expect, it } from 'vitest';
import {
  exportBackupJson,
  exportEventsCsv,
  exportLegsCsv,
  mergeById,
  parseBackupJson,
} from '../export';
import { SEED_LINES, SEED_STOPS } from '../seedData';
import {
  createBoardedEvent,
  createCommute,
  createEndEvent,
  createGotOffEvent,
  createReachedStopEvent,
  deriveState,
  syncCommuteBounds,
} from '../stateMachine';

const stopById = (id: string) => SEED_STOPS.find((s) => s.id === id)!;
const lineById = (id: string) => SEED_LINES.find((l) => l.id === id)!;
const t = (hhmmss: string) => `2026-12-15T${hhmmss}.000Z`;

describe('export & backup', () => {
  it('escapes commas and quotes in CSV for both events and derived legs', () => {
    let c = createCommute('home', t('08:00:00'));
    c.weather = 'rain';
    c.tags = ['Raining', 'Heavy Traffic'];
    c.note = 'Crazy traffic, "roadworks" near bridge';
    c.events.push(createReachedStopEvent(stopById('stop_mount_argus_mill_bus'), t('08:04:00')));
    c.events.push(
      createBoardedEvent(
        lineById('line_f1_bus'),
        deriveState(c.events).currentStop,
        t('08:07:00'),
        'Stuck on Harold\'s Cross, driver said "diversion"'
      )
    );
    c.events.push(createGotOffEvent(stopById('stop_spencer_place_bus'), 'walking', t('08:30:00')));
    c.events.push(createEndEvent(t('08:35:00')));
    c = syncCommuteBounds(c);

    const eventsCsv = exportEventsCsv([c]);
    const eventLines = eventsCsv.trim().split('\r\n');
    expect(eventLines).toHaveLength(6); // header + 5 events
    expect(eventsCsv).toContain('"Crazy traffic, ""roadworks"" near bridge"');
    expect(eventsCsv).toContain('"Stuck on Harold\'s Cross, driver said ""diversion"""');

    const legsCsv = exportLegsCsv([c]);
    const legLines = legsCsv.trim().split('\r\n');
    expect(legLines).toHaveLength(5); // header + walk, wait, ride, walk
    expect(legLines[0]).toContain('commute_total_sec,commute_pause_sec,commute_net_sec');
    expect(legsCsv).toContain(',2100,0,2100');
  });

  it('round-trips JSON backup and merges without duplicating IDs', () => {
    const c1 = createCommute('home', t('08:00:00'));
    const c2 = createCommute('work', t('17:00:00'));
    const json = exportBackupJson([c1, c2], SEED_STOPS, SEED_LINES);
    const parsed = parseBackupJson(json);

    expect(parsed.commutes).toHaveLength(2);
    expect(parsed.stops).toHaveLength(SEED_STOPS.length);
    expect(parsed.lines).toHaveLength(SEED_LINES.length);

    const merged = mergeById([c1], parsed.commutes);
    expect(merged).toHaveLength(2);
  });
});
