import { computeCommuteSummary, deriveLegs } from './deriveLegs';
import { formatDayOfWeek, formatLocalDate, formatLocalTime, nowIso } from './time';
import type { BackupPayload, Commute, Stop, TransitLine } from './types';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvRow(cells: (string | number | boolean | null | undefined)[]): string {
  return cells.map(escapeCsvCell).join(',');
}

export function exportEventsCsv(commutes: Commute[]): string {
  const header = [
    'commute_id',
    'event_seq',
    'date_local',
    'time_local',
    'timestamp_iso',
    'timezone',
    'origin',
    'destination',
    'status',
    'event_type',
    'stop_name',
    'stop_mode',
    'line_name',
    'line_mode',
    'next_state',
    'incident_kind',
    'event_note',
    'weather',
    'commute_tags',
    'commute_note',
  ];

  const rows: string[] = [toCsvRow(header)];

  for (const commute of commutes) {
    if (commute.status === 'discarded') continue;
    const tagsStr = commute.tags.join(';');
    commute.events.forEach((ev, idx) => {
      rows.push(
        toCsvRow([
          commute.id,
          idx + 1,
          formatLocalDate(ev.timestamp),
          formatLocalTime(ev.timestamp, true),
          ev.timestamp,
          commute.timezone,
          commute.origin,
          commute.destination,
          commute.status,
          ev.type,
          ev.stopName ?? '',
          ev.stopMode ?? '',
          ev.lineName ?? '',
          ev.lineMode ?? '',
          ev.nextState ?? '',
          ev.incidentKind ?? '',
          ev.note ?? '',
          commute.weather ?? '',
          tagsStr,
          commute.note ?? '',
        ])
      );
    });
  }

  return rows.join('\r\n') + '\r\n';
}

export function exportLegsCsv(commutes: Commute[]): string {
  const header = [
    'commute_id',
    'leg_seq',
    'date_local',
    'day_of_week',
    'origin',
    'destination',
    'leg_type',
    'start_time_local',
    'end_time_local',
    'start_iso',
    'end_iso',
    'duration_sec',
    'from_stop',
    'from_mode',
    'to_stop',
    'to_mode',
    'mode',
    'line',
    'wait_outcome',
    'zero_wait',
    'wait_incidents_count',
    'wait_incidents',
    'leg_note',
    'weather',
    'commute_tags',
    'commute_note',
    'commute_total_sec',
    'commute_pause_sec',
    'commute_net_sec',
  ];

  const rows: string[] = [toCsvRow(header)];

  for (const commute of commutes) {
    if (commute.status !== 'completed') continue;
    const legs = deriveLegs(commute);
    const summary = computeCommuteSummary(commute, legs);
    const tagsStr = commute.tags.join(';');

    for (const leg of legs) {
      rows.push(
        toCsvRow([
          commute.id,
          leg.legSeq,
          formatLocalDate(leg.startIso),
          formatDayOfWeek(leg.startIso),
          commute.origin,
          commute.destination,
          leg.legType,
          formatLocalTime(leg.startIso, true),
          formatLocalTime(leg.endIso, true),
          leg.startIso,
          leg.endIso,
          leg.durationSec,
          leg.fromStopName ?? '',
          leg.fromStopMode ?? '',
          leg.toStopName ?? '',
          leg.toStopMode ?? '',
          leg.mode ?? '',
          leg.lineName ?? '',
          leg.waitOutcome ?? '',
          leg.zeroWait,
          leg.waitIncidentsCount,
          leg.waitIncidents.join(';'),
          leg.note,
          commute.weather ?? '',
          tagsStr,
          commute.note ?? '',
          summary.totalElapsedSec,
          summary.pauseDurationSec,
          summary.netCommuteSec,
        ])
      );
    }
  }

  return rows.join('\r\n') + '\r\n';
}

export function exportBackupJson(
  commutes: Commute[],
  stops: Stop[],
  lines: TransitLine[]
): string {
  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: nowIso(),
    commutes,
    stops,
    lines,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(jsonText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file structure is invalid.');
  }

  const obj = parsed as Partial<BackupPayload>;
  if (!Array.isArray(obj.commutes)) {
    throw new Error('Backup file is missing a commutes array.');
  }

  return {
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : nowIso(),
    commutes: obj.commutes,
    stops: Array.isArray(obj.stops) ? obj.stops : [],
    lines: Array.isArray(obj.lines) ? obj.lines : [],
  };
}

export function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return Array.from(map.values());
}

export async function shareOrDownloadFile(
  filename: string,
  content: string,
  mimeType: string
): Promise<'shared' | 'downloaded'> {
  const blob = new Blob([content], { type: mimeType });

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename,
        });
        return 'shared';
      }
    } catch (err) {
      // User cancelled share sheet -> do not double-download; otherwise fall back to download
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
