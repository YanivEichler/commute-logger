import { useState } from 'react';
import type { Stop, TransitLine, TransitMode } from '../core/types';

interface CatalogViewProps {
  stops: Stop[];
  lines: TransitLine[];
  onAddStop: (name: string, mode: TransitMode) => void;
  onUpdateStop: (stop: Stop) => void;
  onDeleteStop: (id: string) => void;
  onAddLine: (name: string, mode: TransitMode) => void;
  onUpdateLine: (line: TransitLine) => void;
  onDeleteLine: (id: string) => void;
  onResetCatalog: () => void;
}

export function CatalogView({
  stops,
  lines,
  onAddStop,
  onUpdateStop,
  onDeleteStop,
  onAddLine,
  onUpdateLine,
  onDeleteLine,
  onResetCatalog,
}: CatalogViewProps) {
  const [tab, setTab] = useState<'stops' | 'lines'>('stops');
  const [nameInput, setNameInput] = useState('');
  const [modeInput, setModeInput] = useState<TransitMode>('bus');

  const handleAdd = () => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    if (tab === 'stops') {
      onAddStop(trimmed, modeInput);
    } else {
      onAddLine(trimmed, modeInput);
    }
    setNameInput('');
  };

  const sortedStops = [...stops].sort((a, b) => a.name.localeCompare(b.name));
  const sortedLines = [...lines].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="segmented">
        <button
          type="button"
          className={`seg-btn ${tab === 'stops' ? 'active walk' : ''}`}
          onClick={() => setTab('stops')}
        >
          Stops ({stops.length})
        </button>
        <button
          type="button"
          className={`seg-btn ${tab === 'lines' ? 'active finish' : ''}`}
          onClick={() => setTab('lines')}
        >
          Lines ({lines.length})
        </button>
      </div>

      {/* Add Form */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className="section-label" style={{ margin: 0 }}>
          Add New {tab === 'stops' ? 'Stop' : 'Line'}
        </p>
        <input
          type="text"
          className="text-input"
          placeholder={tab === 'stops' ? 'e.g. Harold\'s Cross Bridge' : 'e.g. 15A, C1, Red Line'}
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleAdd();
          }}
        />
        <div className="inline-add-row">
          <div className="segmented" style={{ width: 150 }}>
            <button
              type="button"
              className={`seg-btn ${modeInput === 'bus' ? 'active wait' : ''}`}
              onClick={() => setModeInput('bus')}
            >
              Bus
            </button>
            <button
              type="button"
              className={`seg-btn ${modeInput === 'tram' ? 'active finish' : ''}`}
              onClick={() => setModeInput('tram')}
            >
              Tram
            </button>
          </div>
          <button
            type="button"
            className="action-btn primary-walk"
            style={{ minHeight: 42, fontSize: '0.9rem' }}
            disabled={!nameInput.trim()}
            onClick={handleAdd}
          >
            + Add
          </button>
        </div>
      </div>

      {/* List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {tab === 'stops'
          ? sortedStops.map((s) => (
              <div key={s.id} className="catalog-row">
                <div className="catalog-name">
                  <span>{s.name}</span>
                  <span className={`mode-badge ${s.mode}`}>{s.mode}</span>
                </div>
                <div className="catalog-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() =>
                      onUpdateStop({ ...s, mode: s.mode === 'bus' ? 'tram' : 'bus' })
                    }
                  >
                    Switch
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      const renamed = window.prompt('Rename stop:', s.name);
                      if (renamed && renamed.trim()) {
                        onUpdateStop({ ...s, name: renamed.trim() });
                      }
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={() => {
                      if (window.confirm(`Remove "${s.name} (${s.mode})"? Past logs stay intact.`)) {
                        onDeleteStop(s.id);
                      }
                    }}
                  >
                    Del
                  </button>
                </div>
              </div>
            ))
          : sortedLines.map((l) => (
              <div key={l.id} className="catalog-row">
                <div className="catalog-name">
                  <span>{l.name}</span>
                  <span className={`mode-badge ${l.mode}`}>{l.mode}</span>
                </div>
                <div className="catalog-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() =>
                      onUpdateLine({ ...l, mode: l.mode === 'bus' ? 'tram' : 'bus' })
                    }
                  >
                    Switch
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      const renamed = window.prompt('Rename line:', l.name);
                      if (renamed && renamed.trim()) {
                        onUpdateLine({ ...l, name: renamed.trim() });
                      }
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={() => {
                      if (window.confirm(`Remove "${l.name} (${l.mode})"? Past logs stay intact.`)) {
                        onDeleteLine(l.id);
                      }
                    }}
                  >
                    Del
                  </button>
                </div>
              </div>
            ))}
      </div>

      <button
        type="button"
        className="action-btn secondary"
        style={{ marginTop: 8 }}
        onClick={() => {
          if (
            window.confirm(
              'Reset Stops & Lines to the starter Dublin set? Past commute logs will not be affected.'
            )
          ) {
            onResetCatalog();
          }
        }}
      >
        Reset to Starter Catalog
      </button>
    </div>
  );
}
