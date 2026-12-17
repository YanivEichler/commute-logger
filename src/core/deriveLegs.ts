import { diffSec } from './time';
import type {
  Commute,
  CommuteEvent,
  CommuteLeg,
  CommuteSummary,
  LegType,
  TransitMode,
  WaitIncidentKind,
  WaitOutcome,
} from './types';

interface OpenLeg {
  legType: LegType;
  startIso: string;
  fromStopName: string | null;
  fromStopMode: TransitMode | null;
  mode: TransitMode | null;
  lineName: string | null;
  incidents: WaitIncidentKind[];
  notes: string[];
}

function joinNotes(parts: (string | undefined | null)[]): string {
  return parts
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p))
    .join(' | ');
}

/**
 * Deterministically derives ordered walk / wait / ride / pause legs from raw commute events.
 * For active (unfinished) commutes, pass `nowIsoOverride` to compute live in-progress totals.
 */
export function deriveLegs(commute: Commute, nowIsoOverride?: string): CommuteLeg[] {
  const legs: CommuteLeg[] = [];
  let open = null as OpenLeg | null;
  let pausedFromType = null as 'walk' | 'wait' | null;
  let pausedAtStop = null as { name: string | null; mode: TransitMode | null } | null;
  const getOpen = (): OpenLeg | null => open;

  const pushLeg = (
    leg: OpenLeg,
    endIso: string,
    opts?: {
      toStopName?: string | null;
      toStopMode?: TransitMode | null;
      waitOutcome?: WaitOutcome | null;
      zeroWait?: boolean;
      extraNote?: string;
    }
  ) => {
    const durationSec = diffSec(leg.startIso, endIso);
    const legNote = joinNotes([...leg.notes, opts?.extraNote]);
    legs.push({
      commuteId: commute.id,
      legSeq: legs.length + 1,
      legType: leg.legType,
      startIso: leg.startIso,
      endIso,
      durationSec,
      fromStopName: leg.fromStopName,
      fromStopMode: leg.fromStopMode,
      toStopName: opts?.toStopName ?? null,
      toStopMode: opts?.toStopMode ?? null,
      mode: leg.mode,
      lineName: leg.lineName,
      waitOutcome: leg.legType === 'wait' ? opts?.waitOutcome ?? null : null,
      zeroWait: leg.legType === 'wait' ? Boolean(opts?.zeroWait) : false,
      waitIncidentsCount: leg.legType === 'wait' ? leg.incidents.length : 0,
      waitIncidents: leg.legType === 'wait' ? [...leg.incidents] : [],
      note: legNote,
    });
  };

  for (let i = 0; i < commute.events.length; i++) {
    const ev: CommuteEvent = commute.events[i];

    switch (ev.type) {
      case 'commute_start': {
        open = {
          legType: 'walk',
          startIso: ev.timestamp,
          fromStopName: commute.origin === 'home' ? 'Home' : 'Work',
          fromStopMode: null,
          mode: null,
          lineName: null,
          incidents: [],
          notes: ev.note ? [ev.note] : [],
        };
        break;
      }

      case 'reached_stop': {
        if (open) {
          pushLeg(open, ev.timestamp, {
            toStopName: ev.stopName ?? null,
            toStopMode: ev.stopMode ?? null,
            waitOutcome: open.legType === 'wait' ? 'changed_plan' : null,
          });
        }
        open = {
          legType: 'wait',
          startIso: ev.timestamp,
          fromStopName: ev.stopName ?? null,
          fromStopMode: ev.stopMode ?? null,
          mode: ev.stopMode ?? null,
          lineName: null,
          incidents: [],
          notes: ev.note ? [ev.note] : [],
        };
        break;
      }

      case 'boarded': {
        const prevOpen = getOpen();
        if (prevOpen) {
          const isZeroWait =
            prevOpen.legType === 'wait' && diffSec(prevOpen.startIso, ev.timestamp) === 0;
          pushLeg(prevOpen, ev.timestamp, {
            toStopName: ev.stopName ?? prevOpen.fromStopName,
            toStopMode: ev.stopMode ?? prevOpen.fromStopMode,
            waitOutcome: prevOpen.legType === 'wait' ? 'boarded' : null,
            zeroWait: isZeroWait,
          });
        }
        open = {
          legType: 'ride',
          startIso: ev.timestamp,
          fromStopName: ev.stopName ?? prevOpen?.fromStopName ?? null,
          fromStopMode: ev.stopMode ?? prevOpen?.fromStopMode ?? null,
          mode: ev.lineMode ?? ev.stopMode ?? null,
          lineName: ev.lineName ?? null,
          incidents: [],
          notes: ev.note ? [ev.note] : [],
        };
        break;
      }

      case 'got_off': {
        if (open) {
          pushLeg(open, ev.timestamp, {
            toStopName: ev.stopName ?? null,
            toStopMode: ev.stopMode ?? null,
            extraNote: ev.note,
          });
        }
        // Check if next event is a batched simultaneous commute_end (skip redundant 0s walk)
        const nextEv = commute.events[i + 1];
        const isImmediateEnd =
          nextEv?.type === 'commute_end' &&
          ((ev.batchId && nextEv.batchId === ev.batchId) ||
            diffSec(ev.timestamp, nextEv.timestamp) === 0);

        if (isImmediateEnd) {
          open = null;
        } else if (ev.nextState === 'waiting') {
          open = {
            legType: 'wait',
            startIso: ev.timestamp,
            fromStopName: ev.stopName ?? null,
            fromStopMode: ev.stopMode ?? null,
            mode: ev.stopMode ?? null,
            lineName: null,
            incidents: [],
            notes: [],
          };
        } else {
          open = {
            legType: 'walk',
            startIso: ev.timestamp,
            fromStopName: ev.stopName ?? null,
            fromStopMode: ev.stopMode ?? null,
            mode: null,
            lineName: null,
            incidents: [],
            notes: [],
          };
        }
        break;
      }

      case 'started_walking': {
        const prevOpen = getOpen();
        const stopName: string | null = ev.stopName ?? prevOpen?.fromStopName ?? null;
        const stopMode: TransitMode | null = ev.stopMode ?? prevOpen?.fromStopMode ?? null;
        if (prevOpen) {
          pushLeg(prevOpen, ev.timestamp, {
            toStopName: stopName,
            toStopMode: stopMode,
            waitOutcome: prevOpen.legType === 'wait' ? 'changed_plan' : null,
          });
        }
        open = {
          legType: 'walk',
          startIso: ev.timestamp,
          fromStopName: stopName,
          fromStopMode: stopMode,
          mode: null,
          lineName: null,
          incidents: [],
          notes: ev.note ? [ev.note] : [],
        };
        break;
      }

      case 'wait_incident': {
        if (open && open.legType === 'wait') {
          if (ev.incidentKind) {
            open.incidents.push(ev.incidentKind);
          }
          const label =
            ev.incidentKind === 'bus_full'
              ? 'Bus full/drove past'
              : ev.incidentKind === 'ghost_bus'
                ? 'Cancelled/ghost'
                : 'Incident';
          const detail = [label, ev.lineName ? `(${ev.lineName})` : '', ev.note ?? '']
            .filter(Boolean)
            .join(' ');
          open.notes.push(detail);
        }
        break;
      }

      case 'paused': {
        if (open) {
          pausedFromType = open.legType === 'wait' ? 'wait' : 'walk';
          pausedAtStop =
            open.legType === 'wait'
              ? { name: open.fromStopName, mode: open.fromStopMode }
              : null;
          pushLeg(open, ev.timestamp, {
            toStopName: open.legType === 'wait' ? open.fromStopName : null,
            toStopMode: open.legType === 'wait' ? open.fromStopMode : null,
            waitOutcome: open.legType === 'wait' ? 'paused' : null,
          });
        } else {
          pausedFromType = 'walk';
          pausedAtStop = null;
        }
        open = {
          legType: 'pause',
          startIso: ev.timestamp,
          fromStopName: ev.stopName ?? pausedAtStop?.name ?? null,
          fromStopMode: ev.stopMode ?? pausedAtStop?.mode ?? null,
          mode: null,
          lineName: null,
          incidents: [],
          notes: ev.note ? [ev.note] : [],
        };
        break;
      }

      case 'resumed': {
        if (open) {
          pushLeg(open, ev.timestamp, {
            toStopName: open.fromStopName,
            toStopMode: open.fromStopMode,
          });
        }
        const targetType: 'walk' | 'wait' =
          ev.nextState === 'waiting'
            ? 'wait'
            : ev.nextState === 'walking'
              ? 'walk'
              : pausedFromType ?? 'walk';
        const resumeStopName: string | null =
          targetType === 'wait' ? ev.stopName ?? pausedAtStop?.name ?? null : null;
        const resumeStopMode: TransitMode | null =
          targetType === 'wait' ? ev.stopMode ?? pausedAtStop?.mode ?? null : null;

        open = {
          legType: targetType,
          startIso: ev.timestamp,
          fromStopName: resumeStopName,
          fromStopMode: resumeStopMode,
          mode: targetType === 'wait' ? resumeStopMode : null,
          lineName: null,
          incidents: [],
          notes: ev.note ? [ev.note] : [],
        };
        pausedFromType = null;
        pausedAtStop = null;
        break;
      }

      case 'commute_end': {
        if (open) {
          pushLeg(open, ev.timestamp, {
            toStopName: commute.destination === 'home' ? 'Home' : 'Work',
            toStopMode: null,
            waitOutcome: open.legType === 'wait' ? 'ended' : null,
            extraNote: ev.note,
          });
          open = null;
        }
        break;
      }
    }
  }

  if (open && nowIsoOverride) {
    pushLeg(open, nowIsoOverride, {
      waitOutcome: open.legType === 'wait' ? 'active' : null,
    });
  }

  return legs;
}

export function computeCommuteSummary(
  commute: Commute,
  legs: CommuteLeg[],
  nowIsoOverride?: string
): CommuteSummary {
  let totalWalkSec = 0;
  let totalWaitSec = 0;
  let totalRideSec = 0;
  let pauseDurationSec = 0;
  let numRides = 0;
  let abandonedWaits = 0;
  let incidentsCount = 0;

  for (const leg of legs) {
    switch (leg.legType) {
      case 'walk':
        totalWalkSec += leg.durationSec;
        break;
      case 'wait':
        totalWaitSec += leg.durationSec;
        if (leg.waitOutcome === 'changed_plan') abandonedWaits += 1;
        incidentsCount += leg.waitIncidentsCount;
        break;
      case 'ride':
        totalRideSec += leg.durationSec;
        numRides += 1;
        break;
      case 'pause':
        pauseDurationSec += leg.durationSec;
        break;
    }
  }

  const endRef = commute.endedAt ?? nowIsoOverride ?? commute.startedAt;
  const totalElapsedSec = diffSec(commute.startedAt, endRef);
  const netCommuteSec = Math.max(0, totalElapsedSec - pauseDurationSec);
  const numTransfers = Math.max(0, numRides - 1);

  return {
    totalElapsedSec,
    pauseDurationSec,
    netCommuteSec,
    totalWalkSec,
    totalWaitSec,
    totalRideSec,
    numRides,
    numTransfers,
    abandonedWaits,
    incidentsCount,
  };
}
