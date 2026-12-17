import { describe, expect, it } from 'vitest';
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
import { rankLines, rankStops } from '../suggestions';

const stopById = (id: string) => SEED_STOPS.find((s) => s.id === id)!;
const lineById = (id: string) => SEED_LINES.find((l) => l.id === id)!;
const t = (hhmmss: string) => `2026-12-15T${hhmmss}.000Z`;

describe('contextual suggestions', () => {
  it('promotes learned lines for a waiting stop and learned alighting stops for a riding line', () => {
    let c = createCommute('home', t('08:00:00'));
    c.events.push(createReachedStopEvent(stopById('stop_mount_argus_mill_bus'), t('08:04:00')));
    c.events.push(
      createBoardedEvent(lineById('line_f1_bus'), deriveState(c.events).currentStop, t('08:07:00'))
    );
    c.events.push(createGotOffEvent(stopById('stop_kevin_street_bus'), 'walking', t('08:20:00')));
    c.events.push(createReachedStopEvent(stopById('stop_st_patricks_bus'), t('08:23:00')));
    c.events.push(
      createBoardedEvent(lineById('line_151_bus'), deriveState(c.events).currentStop, t('08:28:00'))
    );
    c.events.push(createGotOffEvent(stopById('stop_spencer_place_bus'), 'walking', t('08:40:00')));
    c.events.push(createEndEvent(t('08:45:00')));
    c = syncCommuteBounds(c);

    // Waiting at Mount Argus Mill -> F1 should be top recommendation
    const lineRank = rankLines(SEED_LINES, [c], {
      waitingStop: { id: 'stop_mount_argus_mill_bus', name: 'Mount Argus Mill', mode: 'bus' },
    });
    expect(lineRank.recommended[0].name).toBe('F1');

    // Riding F1 -> Kevin Street should be top alighting stop recommendation
    const alightRank = rankStops(SEED_STOPS, [c], {
      ridingLine: { id: 'line_f1_bus', name: 'F1', mode: 'bus' },
      preferredMode: 'bus',
    });
    expect(alightRank.recommended[0].name).toBe('Kevin Street');

    // Walking after getting off Kevin Street -> St Patrick's should be top next stop
    const transferRank = rankStops(SEED_STOPS, [c], {
      previousStop: { id: 'stop_kevin_street_bus', name: 'Kevin Street', mode: 'bus' },
    });
    expect(transferRank.recommended[0].name).toBe("St Patrick's");
  });
});
