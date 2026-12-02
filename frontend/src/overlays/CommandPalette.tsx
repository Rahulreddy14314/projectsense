import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useSense } from '../context/SenseContext';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  shortcut?: string;
  run: () => void;
}

interface CommandPaletteProps {
  onNavigateSection: (selector: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ onNavigateSection }) => {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    setInstrumentTab,
    setMode,
    connectionStatus,
    injectSimulator,
    setHardwareModalOpen,
    setCalibrationModalOpen,
    startCalibration,
    toggleRecording,
    activeSession,
    config,
    updateConfig,
    toggleEstop,
    estopActive,
    triggerHapticPattern,
    setPresentationMode,
  } = useSense();

  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<PaletteItem[]>(
    () => [
      { id: 'act-0', group: 'ACTS', label: '00 · Hero Monolith', run: () => onNavigateSection('#act-00') },
      { id: 'act-1', group: 'ACTS', label: '01 · The Bottleneck', run: () => onNavigateSection('#act-01') },
      { id: 'act-2', group: 'ACTS', label: '02 · Architecture (Light)', run: () => onNavigateSection('#act-02') },
      { id: 'act-3', group: 'ACTS', label: '03 · Live Instrument', run: () => onNavigateSection('#act-03') },
      { id: 'act-3b', group: 'ACTS', label: '04 · Why It Is Different', run: () => onNavigateSection('#act-04') },
      { id: 'act-4', group: 'ACTS', label: '05 · Field Ops', run: () => onNavigateSection('#act-05') },
      { id: 'act-5', group: 'ACTS', label: '06 · Execution Roadmap', run: () => onNavigateSection('#act-06') },
      {
        id: 'tab-1',
        group: 'INSTRUMENT',
        label: 'Sub-tab I · Live Waves',
        shortcut: '1',
        run: () => {
          setInstrumentTab('waves');
          onNavigateSection('#act-03');
        },
      },
      {
        id: 'tab-2',
        group: 'INSTRUMENT',
        label: 'Sub-tab II · DSP & Artifact Lab',
        shortcut: '2',
        run: () => {
          setInstrumentTab('dsp');
          onNavigateSection('#act-03');
        },
      },
      {
        id: 'tab-3',
        group: 'INSTRUMENT',
        label: 'Sub-tab III · Session Archive',
        shortcut: '3',
        run: () => {
          setInstrumentTab('archive');
          onNavigateSection('#act-03');
        },
      },
      {
        id: 'mode-sim',
        group: 'MODE',
        label: 'Switch to Lab Simulator',
        run: () => void setMode('SIMULATOR'),
      },
      {
        id: 'mode-live',
        group: 'MODE',
        label: 'Switch to Live ESP32',
        run: () => {
          if (connectionStatus.serialConnected) void setMode('LIVE_SERIAL');
          else setHardwareModalOpen(true);
        },
      },
      {
        id: 'pres',
        group: 'MODE',
        label: 'Toggle Presentation Mode',
        shortcut: 'F',
        run: () => setPresentationMode((p) => !p),
      },
      { id: 'sim-calm', group: 'PRESET', label: 'Inject · Baseline Calm', run: () => void injectSimulator('BASELINE_CALM', 10) },
      { id: 'sim-alpha', group: 'PRESET', label: 'Inject · Eyes Closed Alpha', run: () => void injectSimulator('EYES_CLOSED_ALPHA', 10) },
      { id: 'sim-smr', group: 'PRESET', label: 'Inject · SMR Motor Imagery', run: () => void injectSimulator('SMR_MOTOR_IMAGERY', 10) },
      { id: 'sim-fat', group: 'PRESET', label: 'Inject · Pre-Fatigue Drift', run: () => void injectSimulator('PRE_FATIGUE_DRIFT', 10) },
      { id: 'sim-tap', group: 'PRESET', label: 'Inject · Tapping Artifact', run: () => void injectSimulator('ARTIFACT_TAPPING', 10) },
      { id: 'sim-jaw', group: 'PRESET', label: 'Inject · Jaw Clench', run: () => void injectSimulator('ARTIFACT_JAW_CLENCH', 10) },
      { id: 'sim-nod', group: 'PRESET', label: 'Inject · Head Nod', run: () => void injectSimulator('ARTIFACT_HEAD_NOD', 10) },
      { id: 'sim-disc', group: 'PRESET', label: 'Inject · Disconnect (>80 mV Freeze)', run: () => void injectSimulator('ARTIFACT_DISCONNECT', 10) },
      { id: 'hw-open', group: 'HARDWARE', label: 'Open Hardware Drawer', run: () => setHardwareModalOpen(true) },
      {
        id: 'cal',
        group: 'HARDWARE',
        label: 'Start 5s Calibration',
        shortcut: 'C',
        run: () => {
          setCalibrationModalOpen(true);
          void startCalibration();
        },
      },
      {
        id: 'rec',
        group: 'HARDWARE',
        label: activeSession.recording ? 'Stop Recording' : 'Start Recording',
        shortcut: 'R',
        run: () => void toggleRecording(),
      },
      {
        id: 'mac',
        group: 'DSP',
        label: config.macEnabled ? 'Disable MAC Filter' : 'Enable MAC Filter',
        shortcut: 'M',
        run: () => void updateConfig({ macEnabled: !config.macEnabled }),
      },
      {
        id: 'estop',
        group: 'SAFETY',
        label: estopActive ? 'Release E-STOP' : 'Engage E-STOP',
        run: () => void toggleEstop(!estopActive),
      },
      { id: 'hap-h', group: 'HAPTIC', label: 'Fire Directional Hazard (135°)', run: () => void triggerHapticPattern('DIRECTIONAL_HAZARD', 135) },
      { id: 'hap-f', group: 'HAPTIC', label: 'Fire Ascending Fatigue Burst', run: () => void triggerHapticPattern('ASCENDING_FATIGUE_BURST') },
      { id: 'hap-c', group: 'HAPTIC', label: 'Fire Intent Double-Tap', run: () => void triggerHapticPattern('INTENT_CONFIRM_DOUBLE_TAP') },
      { id: 'hap-v', group: 'HAPTIC', label: 'Fire Valve Seal Pulse', run: () => void triggerHapticPattern('VALVE_SEAL_PULSE') },
    ],
    [
      activeSession.recording,
      config.macEnabled,
      connectionStatus.serialConnected,
      estopActive,
      injectSimulator,
      onNavigateSection,
      setCalibrationModalOpen,
      setHardwareModalOpen,
      setInstrumentTab,
      setMode,
      setPresentationMode,
      startCalibration,
      toggleEstop,
      toggleRecording,
      triggerHapticPattern,
      updateConfig,
    ],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
      setSelectedIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [commandPaletteOpen]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!commandPaletteOpen) return null;

  const exec = (item: PaletteItem | undefined) => {
    if (!item) return;
    setCommandPaletteOpen(false);
    item.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/75 p-4"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div
        role="dialog"
        aria-label="Command palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIdx((p) => (filtered.length ? (p + 1) % filtered.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIdx((p) => (filtered.length ? (p - 1 + filtered.length) % filtered.length : 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            exec(filtered[selectedIdx]);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setCommandPaletteOpen(false);
          }
        }}
        className="w-full max-w-xl bg-[#111110] text-[#F2EFE9] border border-[rgba(242,239,233,0.2)] rounded-[2px] overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[rgba(242,239,233,0.14)]">
          <Search className="w-4 h-4 text-[#B5B0A6] shrink-0" strokeWidth={1.35} />
          <input
            ref={inputRef}
            type="text"
            aria-label="Search commands"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to act, preset, hardware, haptic..."
            className="w-full bg-transparent text-base text-[#F2EFE9] placeholder:text-[#9C988F] focus:outline-none"
          />
          <span className="mono-index text-[#9C988F]">ESC</span>
        </div>

        <div
          data-lenis-prevent
          className="max-h-[54vh] overflow-y-auto divide-y divide-[rgba(242,239,233,0.08)]"
        >
          {filtered.length === 0 ? (
            <div className="py-10 text-center mono-index text-[#9C988F]">NO MATCHES</div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => exec(item)}
                  className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-4 transition-colors ${
                    selected ? 'bg-[#0A0A09] text-[#F2EFE9]' : 'text-[#B5B0A6]'
                  }`}
                >
                  <span className="text-[15px]">{item.label}</span>
                  <span className="flex items-center gap-3 mono-index text-[#9C988F]">
                    <span>{item.group}</span>
                    {item.shortcut && (
                      <span className="px-1.5 py-0.5 border border-[rgba(242,239,233,0.2)] text-[#F2EFE9]">
                        {item.shortcut}
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
