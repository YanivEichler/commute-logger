import type {
  Commute,
  LineRef,
  PlaceType,
  Stop,
  StopRef,
  TransitLine,
  TransitMode,
} from './types';

export interface StopSuggestionContext {
  origin?: PlaceType;
  previousStop?: StopRef | null;
  ridingLine?: LineRef | null;
  preferredMode?: TransitMode | null;
}

export interface LineSuggestionContext {
  waitingStop?: StopRef | null;
}

function keyStop(name: string | null | undefined, mode: TransitMode | null | undefined): string {
  return `${(name ?? '').trim().toLowerCase()}|${mode ?? ''}`;
}

/**
 * Ranks saved stops by learned contextual transitions + overall usage frequency.
 */
export function rankStops(
  stops: Stop[],
  history: Commute[],
  ctx: StopSuggestionContext
): { recommended: Stop[]; others: Stop[] } {
  const contextScores = new Map<string, number>();

  const targetLineName = ctx.ridingLine?.name?.toLowerCase() ?? null;
  const targetPrevStopKey = ctx.previousStop?.name
    ? keyStop(ctx.previousStop.name, ctx.previousStop.mode)
    : null;

  for (const commute of history) {
    const events = commute.events;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];

      // 1. Getting off a specific line -> stops usually alighted from that line
      if (targetLineName && ev.type === 'boarded' && ev.lineName?.toLowerCase() === targetLineName) {
        for (let j = i + 1; j < events.length; j++) {
          if (events[j].type === 'got_off' && events[j].stopName) {
            const k = keyStop(events[j].stopName, events[j].stopMode);
            contextScores.set(k, (contextScores.get(k) ?? 0) + 10);
            break;
          }
          if (events[j].type === 'boarded') break;
        }
      }

      // 2. Walking after a previous stop -> next stop usually reached
      if (
        targetPrevStopKey &&
        (ev.type === 'got_off' || ev.type === 'started_walking') &&
        keyStop(ev.stopName, ev.stopMode) === targetPrevStopKey
      ) {
        for (let j = i + 1; j < events.length; j++) {
          if (events[j].type === 'reached_stop' && events[j].stopName) {
            const k = keyStop(events[j].stopName, events[j].stopMode);
            contextScores.set(k, (contextScores.get(k) ?? 0) + 8);
            break;
          }
          if (events[j].type === 'got_off' || events[j].type === 'commute_end') break;
        }
      }

      // 3. First stop after leaving origin (Home / Work)
      if (!targetLineName && !targetPrevStopKey && ctx.origin && commute.origin === ctx.origin) {
        if (ev.type === 'commute_start') {
          for (let j = i + 1; j < events.length; j++) {
            if (events[j].type === 'reached_stop' && events[j].stopName) {
              const k = keyStop(events[j].stopName, events[j].stopMode);
              contextScores.set(k, (contextScores.get(k) ?? 0) + 6);
              break;
            }
          }
        }
      }
    }
  }

  const scored = stops.map((stop) => {
    const k = keyStop(stop.name, stop.mode);
    let score = contextScores.get(k) ?? 0;
    const modeBoost = ctx.preferredMode && stop.mode === ctx.preferredMode ? 3 : 0;
    const isContextual = score > 0;
    score += modeBoost + Math.min(stop.usageCount, 50) * 0.2;
    return { stop, score, isContextual };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.stop.name.localeCompare(b.stop.name);
  });

  const recommended: Stop[] = [];
  const others: Stop[] = [];
  for (const item of scored) {
    if (item.isContextual && recommended.length < 6) {
      recommended.push(item.stop);
    } else {
      others.push(item.stop);
    }
  }

  // If no learned context yet, promote matching-mode or most-used stops into quick picks
  if (recommended.length === 0) {
    const matchingMode = ctx.preferredMode
      ? others.filter((s) => s.mode === ctx.preferredMode)
      : others;
    const top = matchingMode.slice(0, 5);
    const topIds = new Set(top.map((s) => s.id));
    return {
      recommended: top,
      others: others.filter((s) => !topIds.has(s.id)),
    };
  }

  return { recommended, others };
}

/**
 * Ranks saved transit lines by lines previously boarded at the waiting stop + mode match + usage.
 */
export function rankLines(
  lines: TransitLine[],
  history: Commute[],
  ctx: LineSuggestionContext
): { recommended: TransitLine[]; others: TransitLine[] } {
  const stopKey = ctx.waitingStop?.name
    ? keyStop(ctx.waitingStop.name, ctx.waitingStop.mode)
    : null;
  const preferredMode = ctx.waitingStop?.mode ?? null;

  const contextScores = new Map<string, number>();

  if (stopKey) {
    for (const commute of history) {
      let currentStopKey: string | null = null;
      for (const ev of commute.events) {
        if (ev.type === 'reached_stop' || ev.type === 'got_off') {
          currentStopKey = keyStop(ev.stopName, ev.stopMode);
        } else if (ev.type === 'boarded' && ev.lineName) {
          const evStopKey = ev.stopName ? keyStop(ev.stopName, ev.stopMode) : currentStopKey;
          if (evStopKey === stopKey) {
            const lk = `${ev.lineName.toLowerCase()}|${ev.lineMode ?? ''}`;
            contextScores.set(lk, (contextScores.get(lk) ?? 0) + 10);
          }
        }
      }
    }
  }

  const scored = lines.map((line) => {
    const lk = `${line.name.toLowerCase()}|${line.mode}`;
    const ctxScore = contextScores.get(lk) ?? 0;
    const modeMatch = preferredMode ? (line.mode === preferredMode ? 4 : -4) : 0;
    const score = ctxScore + modeMatch + Math.min(line.usageCount, 50) * 0.2;
    return { line, score, isContextual: ctxScore > 0 };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.line.name.localeCompare(b.line.name);
  });

  const recommended: TransitLine[] = [];
  const others: TransitLine[] = [];
  for (const item of scored) {
    if (item.isContextual && recommended.length < 6) {
      recommended.push(item.line);
    } else {
      others.push(item.line);
    }
  }

  if (recommended.length === 0 && preferredMode) {
    const modeMatching = others.filter((l) => l.mode === preferredMode);
    const modeIds = new Set(modeMatching.map((l) => l.id));
    return {
      recommended: modeMatching,
      others: others.filter((l) => !modeIds.has(l.id)),
    };
  }

  return { recommended, others };
}
