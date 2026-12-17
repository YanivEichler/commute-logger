import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveCommuteView } from './components/ActiveCommuteView';
import { CatalogView } from './components/CatalogView';
import { CommuteSummaryModal } from './components/CommuteSummaryModal';
import { EventEditorModal } from './components/EventEditorModal';
import { HistoryView } from './components/HistoryView';
import { TagPickerSheet, type PickerSheetConfig } from './components/TagPickerSheet';
import { mergeById, parseBackupJson } from './core/export';
import {
  appendNoteToEvent,
  createBoardedEvent,
  createBoardedImmediatelyEvents,
  createCommute,
  createEndEvent,
  createGotOffEvent,
  createPauseEvent,
  createReachedStopEvent,
  createResumeEvent,
  createWaitIncidentEvent,
  createWalkAwayEvent,
  deleteEventFromCommute,
  deriveState,
  syncCommuteBounds,
  undoLastEvent,
  updateEventInCommute,
  validateEventTimestamp,
} from './core/stateMachine';
import { generateId, nowIso } from './core/time';
import type {
  Commute,
  PlaceType,
  Stop,
  TransitLine,
  TransitMode,
  WaitIncidentKind,
} from './core/types';
import {
  loadInitialData,
  removeCommute,
  removeLine,
  removeStop,
  requestPersistentStorage,
  resetCatalogToSeed,
  saveCommute,
  saveLine,
  saveManyCommutes,
  saveManyLines,
  saveManyStops,
  saveStop,
} from './storage/db';

type NavTab = 'log' | 'history' | 'catalog';

interface ToastState {
  message: string;
  canUndo?: boolean;
}

export function App() {
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<NavTab>('log');
  const [commutes, setCommutes] = useState<Commute[]>([]);
  const [stops, setStops] = useState<Stop[]>([]);
  const [lines, setLines] = useState<TransitLine[]>([]);

  const [pickerSheet, setPickerSheet] = useState<PickerSheetConfig | null>(null);
  const [editingTarget, setEditingTarget] = useState<{
    commuteId: string;
    eventId: string;
  } | null>(null);
  const [summaryTarget, setSummaryTarget] = useState<{
    commuteId: string;
    isJustFinished: boolean;
  } | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const notify = useCallback((message: string, canUndo = false) => {
    setToast({ message, canUndo });
    if (toastTimer.current) {
      window.clearTimeout(toastTimer.current);
    }
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      await requestPersistentStorage();
      const data = await loadInitialData();
      if (active) {
        setCommutes(data.commutes);
        setStops(data.stops);
        setLines(data.lines);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const activeCommute = useMemo(
    () => commutes.find((c) => c.status === 'active') ?? null,
    [commutes]
  );

  const completedHistory = useMemo(
    () => commutes.filter((c) => c.status === 'completed'),
    [commutes]
  );

  const upsertCommute = useCallback((updated: Commute) => {
    setCommutes((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      const next = exists
        ? prev.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...prev];
      next.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      return next;
    });
    void saveCommute(updated);
  }, []);

  const bumpStopUsage = useCallback((stop: Stop) => {
    const updated: Stop = {
      ...stop,
      usageCount: (stop.usageCount ?? 0) + 1,
      lastUsedAt: nowIso(),
    };
    setStops((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    void saveStop(updated);
  }, []);

  const bumpLineUsage = useCallback((line: TransitLine) => {
    const updated: TransitLine = {
      ...line,
      usageCount: (line.usageCount ?? 0) + 1,
      lastUsedAt: nowIso(),
    };
    setLines((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    void saveLine(updated);
  }, []);

  const handleCreateStop = useCallback((name: string, mode: TransitMode): Stop => {
    const existing = stops.find(
      (s) => s.name.toLowerCase() === name.trim().toLowerCase() && s.mode === mode
    );
    if (existing) return existing;
    const created: Stop = {
      id: generateId('stop'),
      name: name.trim(),
      mode,
      usageCount: 1,
      lastUsedAt: nowIso(),
    };
    setStops((prev) => [...prev, created]);
    void saveStop(created);
    return created;
  }, [stops]);

  const handleCreateLine = useCallback((name: string, mode: TransitMode): TransitLine => {
    const existing = lines.find(
      (l) => l.name.toLowerCase() === name.trim().toLowerCase() && l.mode === mode
    );
    if (existing) return existing;
    const created: TransitLine = {
      id: generateId('line'),
      name: name.trim(),
      mode,
      usageCount: 1,
      lastUsedAt: nowIso(),
    };
    setLines((prev) => [...prev, created]);
    void saveLine(created);
    return created;
  }, [lines]);

  // --- Active Commute Handlers (Timestamp-first!) ---

  const handleStartCommute = (origin: PlaceType) => {
    const created = createCommute(origin, nowIso());
    upsertCommute(created);
    notify(origin === 'home' ? 'Started Home -> Work (Walking)' : 'Started Work -> Home (Walking)');
  };

  const handleReachedStop = () => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const ts = nowIso();
    const ev = createReachedStopEvent(null, ts);
    const updated = syncCommuteBounds({
      ...activeCommute,
      events: [...activeCommute.events, ev],
    });
    upsertCommute(updated);
    setPickerSheet({
      kind: 'reached_stop',
      eventId: ev.id,
      initialTimestamp: ts,
      origin: activeCommute.origin,
      previousStop: derived.lastAlightedStop ?? derived.currentStop,
    });
  };

  const handleBoardedImmediately = () => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const ts = nowIso();
    const [reachedEv, boardedEv] = createBoardedImmediatelyEvents(null, null, ts);
    const updated = syncCommuteBounds({
      ...activeCommute,
      events: [...activeCommute.events, reachedEv, boardedEv],
    });
    upsertCommute(updated);
    setPickerSheet({
      kind: 'boarded_immediate',
      reachedEventId: reachedEv.id,
      boardedEventId: boardedEv.id,
      initialTimestamp: ts,
      origin: activeCommute.origin,
      previousStop: derived.lastAlightedStop ?? derived.currentStop,
    });
  };

  const handleBoarded = () => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const ts = nowIso();
    const ev = createBoardedEvent(null, derived.currentStop, ts);
    const updated = syncCommuteBounds({
      ...activeCommute,
      events: [...activeCommute.events, ev],
    });
    upsertCommute(updated);
    setPickerSheet({
      kind: 'boarded',
      eventId: ev.id,
      initialTimestamp: ts,
      waitingStop: derived.currentStop,
    });
  };

  const handleWalkAway = () => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const ev = createWalkAwayEvent(derived.currentStop, nowIso());
    upsertCommute(
      syncCommuteBounds({
        ...activeCommute,
        events: [...activeCommute.events, ev],
      })
    );
    notify('Switched to walking (changed plan)', true);
  };

  const handleGotOff = () => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const ts = nowIso();
    const ev = createGotOffEvent(null, 'walking', ts);
    const updated = syncCommuteBounds({
      ...activeCommute,
      events: [...activeCommute.events, ev],
    });
    upsertCommute(updated);
    setPickerSheet({
      kind: 'got_off',
      eventId: ev.id,
      initialTimestamp: ts,
      ridingLine: derived.currentLine,
      destination: activeCommute.destination,
    });
  };

  const handlePause = () => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const ts = nowIso();
    const ev = createPauseEvent(
      derived.state === 'waiting' ? derived.currentStop : null,
      ts
    );
    const updated = syncCommuteBounds({
      ...activeCommute,
      events: [...activeCommute.events, ev],
    });
    upsertCommute(updated);
    setPickerSheet({
      kind: 'pause',
      eventId: ev.id,
      initialTimestamp: ts,
    });
  };

  const handleResume = () => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const target = derived.pausedFromState ?? 'walking';
    const ev = createResumeEvent(target, derived.pausedAtStop, nowIso());
    upsertCommute(
      syncCommuteBounds({
        ...activeCommute,
        events: [...activeCommute.events, ev],
      })
    );
    notify(
      target === 'waiting'
        ? `Resumed waiting${derived.pausedAtStop?.name ? ` at ${derived.pausedAtStop.name}` : ''}`
        : 'Resumed walking',
      true
    );
  };

  const handleLogWaitIncident = (kind: WaitIncidentKind) => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    setPickerSheet({
      kind: 'wait_incident',
      initialTimestamp: nowIso(),
      initialKind: kind,
      waitingStop: derived.currentStop,
    });
  };

  const handleFinishCommute = () => {
    if (!activeCommute) return;
    const ev = createEndEvent(nowIso());
    const finished = syncCommuteBounds({
      ...activeCommute,
      events: [...activeCommute.events, ev],
    });
    upsertCommute(finished);
    setSummaryTarget({ commuteId: finished.id, isJustFinished: true });
  };

  const handleUndo = () => {
    if (!activeCommute) return;
    const reverted = undoLastEvent(activeCommute);
    upsertCommute(reverted);
    notify('Undid last step');
  };

  const handleDiscardCommute = () => {
    if (!activeCommute) return;
    const id = activeCommute.id;
    setCommutes((prev) => prev.filter((c) => c.id !== id));
    void removeCommute(id);
    notify('Commute discarded');
  };

  // --- Picker Commit Callbacks ---

  const commitReachedStop = (eventId: string, stop: Stop, timestamp: string, note: string) => {
    if (!activeCommute) return;
    const updated = updateEventInCommute(activeCommute, eventId, {
      timestamp,
      stopId: stop.id,
      stopName: stop.name,
      stopMode: stop.mode,
      note: note.trim() || undefined,
    });
    upsertCommute(updated);
    bumpStopUsage(stop);
    setPickerSheet(null);
    notify(`Waiting at ${stop.name}`, true);
  };

  const commitBoarded = (eventId: string, line: TransitLine, timestamp: string, note: string) => {
    if (!activeCommute) return;
    const updated = updateEventInCommute(activeCommute, eventId, {
      timestamp,
      lineId: line.id,
      lineName: line.name,
      lineMode: line.mode,
      note: note.trim() || undefined,
    });
    upsertCommute(updated);
    bumpLineUsage(line);
    setPickerSheet(null);
    notify(`Riding ${line.name}`, true);
  };

  const commitBoardedImmediate = (
    reachedEventId: string,
    boardedEventId: string,
    stop: Stop,
    line: TransitLine,
    timestamp: string,
    note: string
  ) => {
    if (!activeCommute) return;
    let updated = updateEventInCommute(activeCommute, reachedEventId, {
      timestamp,
      stopId: stop.id,
      stopName: stop.name,
      stopMode: stop.mode,
    });
    updated = updateEventInCommute(updated, boardedEventId, {
      timestamp,
      stopId: stop.id,
      stopName: stop.name,
      stopMode: stop.mode,
      lineId: line.id,
      lineName: line.name,
      lineMode: line.mode,
      note: note.trim() || undefined,
    });
    upsertCommute(updated);
    bumpStopUsage(stop);
    bumpLineUsage(line);
    setPickerSheet(null);
    notify(`Boarded ${line.name} at ${stop.name} (0s wait)`, true);
  };

  const commitGotOff = (
    eventId: string,
    stop: Stop,
    nextAction: 'walking' | 'waiting' | 'finish',
    timestamp: string,
    note: string
  ) => {
    if (!activeCommute) return;
    const updated = updateEventInCommute(activeCommute, eventId, {
      timestamp,
      stopId: stop.id,
      stopName: stop.name,
      stopMode: stop.mode,
      nextState: nextAction === 'waiting' ? 'waiting' : 'walking',
      note: note.trim() || undefined,
    });
    bumpStopUsage(stop);

    if (nextAction === 'finish') {
      const endEv = createEndEvent(timestamp);
      const finished = syncCommuteBounds({
        ...updated,
        events: [...updated.events, endEv],
      });
      upsertCommute(finished);
      setPickerSheet(null);
      setSummaryTarget({ commuteId: finished.id, isJustFinished: true });
    } else {
      upsertCommute(updated);
      setPickerSheet(null);
      notify(
        nextAction === 'waiting'
          ? `Got off at ${stop.name} · Waiting here`
          : `Got off at ${stop.name} · Walking`,
        true
      );
    }
  };

  const commitPause = (eventId: string, timestamp: string, note: string) => {
    if (!activeCommute) return;
    const updated = updateEventInCommute(activeCommute, eventId, {
      timestamp,
      note: note.trim() || undefined,
    });
    upsertCommute(updated);
    setPickerSheet(null);
    notify(note.trim() ? `Paused (${note.trim()})` : 'Commute paused', true);
  };

  const commitWaitIncident = (
    incidentKind: WaitIncidentKind,
    line: TransitLine | null,
    timestamp: string,
    note: string
  ) => {
    if (!activeCommute) return;
    const derived = deriveState(activeCommute.events);
    const ev = createWaitIncidentEvent(incidentKind, derived.currentStop, line, timestamp, note);
    upsertCommute(
      syncCommuteBounds({
        ...activeCommute,
        events: [...activeCommute.events, ev],
      })
    );
    if (line) bumpLineUsage(line);
    setPickerSheet(null);
    notify(
      incidentKind === 'bus_full' ? 'Logged: Bus full / drove past' : 'Logged: Cancelled / ghost',
      true
    );
  };

  const commitNoteToStep = (eventId: string, note: string) => {
    if (!activeCommute) return;
    const updated = appendNoteToEvent(activeCommute, eventId, note);
    upsertCommute(updated);
    setPickerSheet(null);
    notify('Note attached to current step');
  };

  // --- Backup Import ---

  const handleImportBackup = async (jsonText: string) => {
    const payload = parseBackupJson(jsonText);
    const mergedCommutes = mergeById(commutes, payload.commutes).sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt)
    );
    const mergedStops = mergeById(stops, payload.stops);
    const mergedLines = mergeById(lines, payload.lines);

    setCommutes(mergedCommutes);
    setStops(mergedStops);
    setLines(mergedLines);
    await Promise.all([
      saveManyCommutes(mergedCommutes),
      saveManyStops(mergedStops),
      saveManyLines(mergedLines),
    ]);
    notify(`Imported ${payload.commutes.length} commute(s) from backup`);
  };

  // --- Modal Targets ---
  const editingCommute = editingTarget
    ? commutes.find((c) => c.id === editingTarget.commuteId) ?? null
    : null;
  const editingEvent =
    editingCommute && editingTarget
      ? editingCommute.events.find((e) => e.id === editingTarget.eventId) ?? null
      : null;

  const summaryCommute = summaryTarget
    ? commutes.find((c) => c.id === summaryTarget.commuteId) ?? null
    : null;

  if (loading) {
    return (
      <div className="app-shell">
        <div className="empty-state" style={{ marginTop: 80 }}>
          Loading Commute Logger...
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-title">
          <span className="app-title-dot" />
          <span>Commute Logger</span>
        </div>
        {activeCommute ? (
          <button type="button" className="header-pill live" onClick={() => setTab('log')}>
            Live Trip
          </button>
        ) : (
          <span className="header-pill">
            {completedHistory.length} {completedHistory.length === 1 ? 'trip' : 'trips'}
          </span>
        )}
      </header>

      <main className="app-main">
        {tab === 'log' && (
          <ActiveCommuteView
            activeCommute={activeCommute}
            lastCompletedCommute={completedHistory[0] ?? null}
            onStartCommute={handleStartCommute}
            onReachedStop={handleReachedStop}
            onBoardedImmediately={handleBoardedImmediately}
            onBoarded={handleBoarded}
            onWalkAway={handleWalkAway}
            onGotOff={handleGotOff}
            onPause={handlePause}
            onResume={handleResume}
            onLogWaitIncident={handleLogWaitIncident}
            onAddNoteToCurrentStep={(eventId, stepLabel) =>
              setPickerSheet({ kind: 'add_note', eventId, stepLabel })
            }
            onFinishCommute={handleFinishCommute}
            onUndo={handleUndo}
            onDiscardCommute={handleDiscardCommute}
            onEditEvent={(ev) => {
              if (activeCommute) {
                setEditingTarget({ commuteId: activeCommute.id, eventId: ev.id });
              }
            }}
            onInspectCompleted={(c) =>
              setSummaryTarget({ commuteId: c.id, isJustFinished: false })
            }
          />
        )}

        {tab === 'history' && (
          <HistoryView
            commutes={commutes}
            stops={stops}
            lines={lines}
            onSelectCommute={(c) => setSummaryTarget({ commuteId: c.id, isJustFinished: false })}
            onImportBackup={handleImportBackup}
            onNotify={(msg) => notify(msg)}
          />
        )}

        {tab === 'catalog' && (
          <CatalogView
            stops={stops}
            lines={lines}
            onAddStop={(name, mode) => {
              handleCreateStop(name, mode);
              notify(`Added stop "${name}"`);
            }}
            onUpdateStop={(s) => {
              setStops((prev) => prev.map((x) => (x.id === s.id ? s : x)));
              void saveStop(s);
            }}
            onDeleteStop={(id) => {
              setStops((prev) => prev.filter((x) => x.id !== id));
              void removeStop(id);
            }}
            onAddLine={(name, mode) => {
              handleCreateLine(name, mode);
              notify(`Added line "${name}"`);
            }}
            onUpdateLine={(l) => {
              setLines((prev) => prev.map((x) => (x.id === l.id ? l : x)));
              void saveLine(l);
            }}
            onDeleteLine={(id) => {
              setLines((prev) => prev.filter((x) => x.id !== id));
              void removeLine(id);
            }}
            onResetCatalog={() => {
              void (async () => {
                const res = await resetCatalogToSeed();
                setStops(res.stops);
                setLines(res.lines);
                notify('Catalog reset to starter stops & lines');
              })();
            }}
          />
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="bottom-nav">
        <button
          type="button"
          className={`nav-btn ${tab === 'log' ? 'active' : ''}`}
          onClick={() => setTab('log')}
        >
          <span className="nav-icon">⏱</span>
          <span>Log</span>
        </button>
        <button
          type="button"
          className={`nav-btn ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
        >
          <span className="nav-icon">📊</span>
          <span>History</span>
        </button>
        <button
          type="button"
          className={`nav-btn ${tab === 'catalog' ? 'active' : ''}`}
          onClick={() => setTab('catalog')}
        >
          <span className="nav-icon">🚏</span>
          <span>Stops &amp; Lines</span>
        </button>
      </nav>

      {/* Timestamp-first Picker Sheet */}
      {pickerSheet && (
        <TagPickerSheet
          config={pickerSheet}
          stops={stops}
          lines={lines}
          history={completedHistory}
          validateTimestamp={
            activeCommute
              ? (eventId, newIso) => validateEventTimestamp(activeCommute.events, eventId, newIso)
              : undefined
          }
          onCreateStop={handleCreateStop}
          onCreateLine={handleCreateLine}
          onCommitReachedStop={commitReachedStop}
          onCommitBoarded={commitBoarded}
          onCommitBoardedImmediate={commitBoardedImmediate}
          onCommitGotOff={commitGotOff}
          onCommitPause={commitPause}
          onCommitWaitIncident={commitWaitIncident}
          onCommitNote={commitNoteToStep}
          onClose={() => setPickerSheet(null)}
        />
      )}

      {/* Commute Summary Modal */}
      {summaryCommute && !editingTarget && (
        <CommuteSummaryModal
          commute={summaryCommute}
          isJustFinished={summaryTarget?.isJustFinished}
          onUpdateCommuteMeta={(patch) => upsertCommute({ ...summaryCommute, ...patch })}
          onUpdateEndTimestamp={(endEventId, newIso) => {
            const updated = updateEventInCommute(summaryCommute, endEventId, {
              timestamp: newIso,
            });
            upsertCommute(updated);
          }}
          onSelectEvent={(ev) =>
            setEditingTarget({ commuteId: summaryCommute.id, eventId: ev.id })
          }
          onDeleteCommute={() => {
            const id = summaryCommute.id;
            setSummaryTarget(null);
            setCommutes((prev) => prev.filter((c) => c.id !== id));
            void removeCommute(id);
            notify('Commute deleted');
          }}
          onClose={() => setSummaryTarget(null)}
        />
      )}

      {/* Event Editor Modal */}
      {editingCommute && editingEvent && (
        <EventEditorModal
          commute={editingCommute}
          event={editingEvent}
          stops={stops}
          lines={lines}
          onSave={(eventId, patch) => {
            const updated = updateEventInCommute(editingCommute, eventId, patch);
            upsertCommute(updated);
            setEditingTarget(null);
            notify('Step updated');
          }}
          onDelete={(eventId) => {
            const updated = deleteEventFromCommute(editingCommute, eventId);
            upsertCommute(updated);
            setEditingTarget(null);
            notify('Step deleted');
          }}
          onClose={() => setEditingTarget(null)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.message}</span>
          {toast.canUndo && activeCommute && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                setToast(null);
                handleUndo();
              }}
            >
              UNDO
            </button>
          )}
        </div>
      )}
    </div>
  );
}
export default App;
