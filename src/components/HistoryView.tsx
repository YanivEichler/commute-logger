import { useMemo, useRef } from 'react';
import { computeCommuteSummary, deriveLegs } from '../core/deriveLegs';
import {
  exportBackupJson,
  exportEventsCsv,
  exportLegsCsv,
  shareOrDownloadFile,
} from '../core/export';
import { WEATHER_OPTIONS } from '../core/seedData';
import {
  formatCommuteHeadline,
  formatDateFriendly,
  formatDurationHuman,
  formatLocalDate,
  formatLocalTime,
} from '../core/time';
import type { Commute, Stop, TransitLine } from '../core/types';

interface HistoryViewProps {
  commutes: Commute[];
  stops: Stop[];
  lines: TransitLine[];
  onSelectCommute: (commute: Commute) => void;
  onImportBackup: (jsonText: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function HistoryView({
  commutes,
  stops,
  lines,
  onSelectCommute,
  onImportBackup,
  onNotify,
}: HistoryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const completed = useMemo(
    () => commutes.filter((c) => c.status === 'completed'),
    [commutes]
  );

  const stats = useMemo(() => {
    let hwSum = 0;
    let hwCount = 0;
    let whSum = 0;
    let whCount = 0;

    for (const c of completed) {
      const s = computeCommuteSummary(c, deriveLegs(c));
      if (c.origin === 'home') {
        hwSum += s.netCommuteSec;
        hwCount += 1;
      } else {
        whSum += s.netCommuteSec;
        whCount += 1;
      }
    }

    return {
      total: completed.length,
      avgHomeToWork: hwCount > 0 ? Math.round(hwSum / hwCount) : null,
      avgWorkToHome: whCount > 0 ? Math.round(whSum / whCount) : null,
    };
  }, [completed]);

  const dateStamp = formatLocalDate(new Date().toISOString()) || 'export';

  const handleExportLegs = async () => {
    const csv = exportLegsCsv(commutes);
    const res = await shareOrDownloadFile(`commute_legs_${dateStamp}.csv`, csv, 'text/csv');
    onNotify(res === 'shared' ? 'Shared commute legs CSV' : 'Downloaded commute legs CSV');
  };

  const handleExportEvents = async () => {
    const csv = exportEventsCsv(commutes);
    const res = await shareOrDownloadFile(`commute_events_${dateStamp}.csv`, csv, 'text/csv');
    onNotify(res === 'shared' ? 'Shared raw events CSV' : 'Downloaded raw events CSV');
  };

  const handleExportBackup = async () => {
    const json = exportBackupJson(commutes, stops, lines);
    const res = await shareOrDownloadFile(
      `commute_backup_${dateStamp}.json`,
      json,
      'application/json'
    );
    onNotify(res === 'shared' ? 'Shared JSON backup' : 'Downloaded JSON backup');
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      await onImportBackup(text);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import backup.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Quick Stats */}
      <div className="stats-grid">
        <div className="stat-tile">
          <span className="stat-value tabular">{stats.total}</span>
          <span className="stat-label">Logged Trips</span>
        </div>
        <div className="stat-tile">
          <span className="stat-value tabular">
            {stats.avgHomeToWork !== null ? formatDurationHuman(stats.avgHomeToWork) : '--'}
          </span>
          <span className="stat-label">Avg Home-&gt;Work</span>
        </div>
        <div className="stat-tile">
          <span className="stat-value tabular">
            {stats.avgWorkToHome !== null ? formatDurationHuman(stats.avgWorkToHome) : '--'}
          </span>
          <span className="stat-label">Avg Work-&gt;Home</span>
        </div>
      </div>

      {/* Export & Backup Panel */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className="section-label" style={{ margin: 0 }}>
          Dataset Export &amp; Backup
        </p>
        <div className="export-grid">
          <button
            type="button"
            className="export-btn primary"
            disabled={completed.length === 0}
            onClick={handleExportLegs}
          >
            Legs CSV
          </button>
          <button
            type="button"
            className="export-btn primary"
            disabled={commutes.length === 0}
            onClick={handleExportEvents}
          >
            Raw Events CSV
          </button>
          <button type="button" className="export-btn" onClick={handleExportBackup}>
            Backup JSON
          </button>
          <button
            type="button"
            className="export-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Restore JSON
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void handleImportFile(file);
              e.target.value = '';
            }
          }}
        />
      </div>

      {/* Completed Commutes List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p className="section-label" style={{ margin: 0 }}>
          Past Commutes ({completed.length})
        </p>

        {completed.length === 0 ? (
          <div className="card empty-state">
            No completed commutes yet. Start a trip on the Log tab to build your dataset!
          </div>
        ) : (
          completed.map((c) => {
            const legs = deriveLegs(c);
            const summary = computeCommuteSummary(c, legs);
            const rideLines = legs
              .filter((l) => l.legType === 'ride' && l.lineName)
              .map((l) => l.lineName!);
            const weatherEmoji = WEATHER_OPTIONS.find((w) => w.value === c.weather)?.emoji;

            return (
              <button
                key={c.id}
                type="button"
                className="history-card"
                onClick={() => onSelectCommute(c)}
              >
                <div className="history-row-top">
                  <span className="history-dir">
                    {c.origin === 'home' ? 'Home -> Work' : 'Work -> Home'}{' '}
                    {weatherEmoji ?? ''}
                  </span>
                  <span className="history-date tabular">
                    {formatDateFriendly(c.startedAt)} · {formatLocalTime(c.startedAt, false)}
                  </span>
                </div>
                <div className="history-headline">{formatCommuteHeadline(summary)}</div>
                <div className="history-meta">
                  {rideLines.length > 0 && <span>Lines: {rideLines.join(' -> ')}</span>}
                  {summary.abandonedWaits > 0 && <span>· Changed plan</span>}
                  {summary.incidentsCount > 0 && (
                    <span style={{ color: '#fda4af' }}>
                      · {summary.incidentsCount} incident(s)
                    </span>
                  )}
                  {c.tags.length > 0 && <span>· {c.tags.join(', ')}</span>}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
