import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSense } from '../context/SenseContext';
import { ALPHA_VS_BETA_ROWS } from '../data/scenarios';
import { AuditFeed } from '../instrument/AuditFeed';
import { BeltRing } from '../instrument/BeltRing';
import { DataTag } from '../instrument/DataTag';
import { DspLabCanvas } from '../instrument/DspLabCanvas';
import { NlmsLadder } from '../instrument/NlmsLadder';
import { OscilloscopeCanvas } from '../instrument/OscilloscopeCanvas';
import { ReplayCanvas } from '../instrument/ReplayCanvas';
import { StateReadout } from '../instrument/StateReadout';
import { apiClient } from '../services/apiClient';
import { clientArchiveStore } from '../services/clientDsp';
import { SessionDetail, SessionSummary, SimulatorPreset } from '../types/sense';

const ARTIFACT_BENCHMARKS: Array<{
  preset: SimulatorPreset;
  label: string;
  benchmark: string;
}> = [
  { preset: 'ARTIFACT_TAPPING', label: 'Tap Artifact', benchmark: '12.56 dB / 92.8% [REF]' },
  { preset: 'ARTIFACT_JAW_CLENCH', label: 'Jaw Clench', benchmark: '9.03 dB / 86.4% [REF]' },
  { preset: 'ARTIFACT_HEAD_NOD', label: 'Head Nod', benchmark: '6.52 dB / 77.6% [REF]' },
  { preset: 'ARTIFACT_DISCONNECT', label: 'Disconnect Freeze', benchmark: '>80 mV freeze [TARGET]' },
];

export const LiveInstrument: React.FC = () => {
  const {
    instrumentTab,
    setInstrumentTab,
    connectionStatus,
    wsConnected,
    webSerialActive,
    setMode,
    setHardwareModalOpen,
    setCalibrationModalOpen,
    activeSession,
    toggleRecording,
    estopActive,
    toggleEstop,
    activePreset,
    injectSimulator,
    addToast,
  } = useSense();

  const [elapsedSec, setElapsedSec] = useState(0);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeSession.recording || !activeSession.startedAt) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - activeSession.startedAt!) / 1000)));
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [activeSession.recording, activeSession.startedAt]);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [actionsMenuOpen]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  // Archive sub-tab state
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [playIndex, setPlayIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<0.5 | 1 | 2 | 4>(1);

  const loadSessions = useCallback(async () => {
    if (!wsConnected) {
      const localList = clientArchiveStore.listSummaries();
      setSessions(localList);
      if (localList.length > 0) {
        setSelectedId((prev) =>
          prev && localList.some((s) => s.id === prev) ? prev : localList[0].id,
        );
      } else {
        setSelectedId(null);
        setDetail(null);
      }
      return;
    }
    try {
      const res = await apiClient.listSessions();
      const combined = [...clientArchiveStore.listSummaries(), ...res.sessions];
      setSessions(combined);
      if (combined.length > 0) {
        setSelectedId((prev) =>
          prev && combined.some((s) => s.id === prev) ? prev : combined[0].id,
        );
      } else {
        setSelectedId(null);
        setDetail(null);
      }
    } catch {
      const localList = clientArchiveStore.listSummaries();
      setSessions(localList);
      setSelectedId(localList[0]?.id ?? null);
    }
  }, [wsConnected]);

  useEffect(() => {
    if (instrumentTab === 'archive') {
      void loadSessions();
    }
  }, [instrumentTab, activeSession.recording, loadSessions]);

  useEffect(() => {
    if (instrumentTab !== 'archive' || !selectedId) return;
    let cancelled = false;
    setPlaying(false);
    setPlayIndex(0);

    const localDetail = clientArchiveStore.getDetail(selectedId);
    if (localDetail || !wsConnected) {
      setDetail(localDetail);
      return;
    }

    apiClient
      .getSessionDetail(selectedId)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setPlayIndex(0);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          addToast('error', `Failed to load session: ${err instanceof Error ? err.message : String(err)}`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [instrumentTab, selectedId, wsConnected, addToast]);

  useEffect(() => {
    if (!playing || !detail || detail.telemetry.length === 0) return;
    const intervalMs = speed === 0.5 ? 40 : 20;
    const step = speed === 0.5 ? 1 : speed;
    const id = window.setInterval(() => {
      setPlayIndex((prev) => {
        if (prev + step >= detail.telemetry.length - 1) {
          setPlaying(false);
          return detail.telemetry.length - 1;
        }
        return prev + step;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [playing, speed, detail]);

  const eventMarkers = useMemo(() => {
    if (!detail || detail.telemetry.length < 2) return [];
    const startTs = detail.telemetry[0].timestamp;
    const endTs = detail.telemetry[detail.telemetry.length - 1].timestamp;
    const span = Math.max(1, endTs - startTs);
    return detail.events.map((evt) => ({
      id: evt.id,
      severity: evt.severity,
      pct: Math.max(0, Math.min(100, ((evt.timestamp - startTs) / span) * 100)),
    }));
  }, [detail]);

  const handleDelete = async (id: string) => {
    if (clientArchiveStore.deleteSession(id)) {
      setConfirmDeleteId(null);
      addToast('info', 'Session removed');
      await loadSessions();
      return;
    }
    try {
      await apiClient.deleteSession(id);
      setConfirmDeleteId(null);
      addToast('info', 'Session removed');
      await loadSessions();
    } catch (err) {
      addToast('error', `Delete failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const triggerDownload = (id: string, format: 'csv' | 'json') => {
    const localBlobUrl = clientArchiveStore.buildDownloadUrl(id, format);
    const link = document.createElement('a');
    link.href = localBlobUrl ?? apiClient.getExportUrl(id, format);
    link.download = `${id}.${format}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (localBlobUrl) {
      window.setTimeout(() => URL.revokeObjectURL(localBlobUrl), 1000);
    }
  };

  const isLive = connectionStatus.mode === 'LIVE_SERIAL' || webSerialActive;
  const currentReplayFrame = detail?.telemetry[playIndex] ?? null;

  const statusText = isLive
    ? connectionStatus.serialConnected
      ? `${connectionStatus.portPath ?? 'ESP32'} · ${connectionStatus.baudRate} · RX ${connectionStatus.rxRateHz} HZ`
      : `WEB SERIAL · RX ${connectionStatus.rxRateHz} HZ`
    : 'SIMULATOR';

  return (
    <section
      id="act-03"
      className="bg-[#0A0A09] text-[#F2EFE9] border-t border-[rgba(242,239,233,0.14)] py-24 lg:py-32 section-gutters"
    >
      {/* Instrument Header: Two Clean Hairline-Divided Rows */}
      <div className="mb-8">
        {/* Row A: Index, Serif Title, Mode Switch, Live Status */}
        <div className="pb-5 border-b border-[rgba(242,239,233,0.14)] flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="mono-index text-[#9C988F] mb-2">03 / LIVE INSTRUMENT</div>
            <h2 className="font-display text-4xl md:text-5xl text-[#F2EFE9]">
              Real-Time Neural Stream
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-6 mono-index">
            <div className="flex items-center gap-3 pr-5 border-r border-[rgba(242,239,233,0.14)]">
              <button
                type="button"
                onClick={() => void setMode('SIMULATOR')}
                className={`pb-1 border-b transition-colors whitespace-nowrap ${
                  !isLive
                    ? 'text-[#F2EFE9] border-[#F2EFE9]'
                    : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
                }`}
              >
                LAB SIMULATOR
              </button>
              <span className="text-[#9C988F]">/</span>
              <button
                type="button"
                onClick={() => {
                  if (!connectionStatus.serialConnected && !webSerialActive) {
                    setHardwareModalOpen(true);
                  } else {
                    void setMode('LIVE_SERIAL');
                  }
                }}
                className={`pb-1 border-b transition-colors whitespace-nowrap ${
                  isLive
                    ? 'text-[#F2EFE9] border-[#F2EFE9]'
                    : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
                }`}
              >
                LIVE ESP32
              </button>
            </div>

            <div className="inline-flex items-center gap-2 text-[#B5B0A6]">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: isLive ? '#B8F135' : '#9C988F' }}
              />
              <span>{statusText}</span>
            </div>
          </div>
        </div>

        {/* Row B: Sub-tabs on left, Non-wrapping Actions on right (collapsed below 1280px) */}
        <div className="py-4 border-b border-[rgba(242,239,233,0.14)] flex items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-5 mono-index">
            {(
              [
                { id: 'waves', label: 'I. LIVE WAVES' },
                { id: 'dsp', label: 'II. DSP & ARTIFACT LAB' },
                { id: 'archive', label: 'III. SESSION ARCHIVE' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInstrumentTab(tab.id)}
                className={`pb-1 border-b transition-colors whitespace-nowrap ${
                  instrumentTab === tab.id
                    ? 'text-[#F2EFE9] border-[#F2EFE9]'
                    : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Desktop >= 1280px Action Strip */}
          <div className="hidden xl:flex items-center gap-2 mono-index shrink-0">
            <button
              type="button"
              onClick={() => setHardwareModalOpen(true)}
              className="px-3 py-1.5 rounded-[2px] border border-[rgba(242,239,233,0.18)] text-[#B5B0A6] hover:text-[#F2EFE9] hover:border-[rgba(242,239,233,0.45)] transition-colors whitespace-nowrap"
            >
              COM / HARDWARE
            </button>

            <button
              type="button"
              onClick={() => setCalibrationModalOpen(true)}
              className="px-3 py-1.5 rounded-[2px] border border-[rgba(242,239,233,0.18)] text-[#B5B0A6] hover:text-[#F2EFE9] hover:border-[rgba(242,239,233,0.45)] transition-colors whitespace-nowrap"
            >
              CALIBRATE 5S
            </button>

            <button
              type="button"
              onClick={() => void toggleRecording()}
              className={`px-3 py-1.5 rounded-[2px] border transition-colors whitespace-nowrap ${
                activeSession.recording
                  ? 'border-[#E85D2A] text-[#E85D2A]'
                  : 'border-[rgba(242,239,233,0.18)] text-[#B5B0A6] hover:text-[#F2EFE9]'
              }`}
            >
              {activeSession.recording
                ? `REC ${formatTimer(elapsedSec)} · ${activeSession.sampleCount}F`
                : '● REC'}
            </button>

            <button
              type="button"
              aria-label={estopActive ? 'Reset E-STOP' : 'Engage E-STOP'}
              onClick={() => void toggleEstop(!estopActive)}
              className={`px-3 py-1.5 rounded-[2px] border transition-colors whitespace-nowrap ${
                estopActive
                  ? 'bg-[#E85D2A] border-[#E85D2A] text-[#0A0A09]'
                  : 'bg-[#0A0A09] border-[rgba(242,239,233,0.25)] text-[#F2EFE9] hover:border-[#E85D2A]'
              }`}
            >
              E-STOP
            </button>
          </div>

          {/* Below 1280px Collapsed ACTIONS Text Menu */}
          <div className="relative xl:hidden" ref={actionsMenuRef}>
            <button
              type="button"
              aria-label="Open instrument actions menu"
              onClick={() => setActionsMenuOpen((p) => !p)}
              className={`px-3 py-1.5 rounded-[2px] border mono-index whitespace-nowrap ${
                estopActive
                  ? 'border-[#E85D2A] text-[#E85D2A]'
                  : 'border-[rgba(242,239,233,0.22)] text-[#F2EFE9]'
              }`}
            >
              ACTIONS {estopActive ? '· E-STOP' : ''}
            </button>

            {actionsMenuOpen && (
              <div className="absolute right-0 mt-2 w-60 bg-[#111110] border border-[rgba(242,239,233,0.2)] rounded-[2px] z-30 divide-y divide-[rgba(242,239,233,0.1)] mono-index">
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    setHardwareModalOpen(true);
                  }}
                  className="w-full text-left px-3 py-2.5 text-[#F2EFE9] hover:bg-[#0A0A09]"
                >
                  COM / HARDWARE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    setCalibrationModalOpen(true);
                  }}
                  className="w-full text-left px-3 py-2.5 text-[#F2EFE9] hover:bg-[#0A0A09]"
                >
                  CALIBRATE 5S
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void toggleRecording();
                  }}
                  className={`w-full text-left px-3 py-2.5 hover:bg-[#0A0A09] ${
                    activeSession.recording ? 'text-[#E85D2A]' : 'text-[#F2EFE9]'
                  }`}
                >
                  {activeSession.recording
                    ? `STOP REC (${formatTimer(elapsedSec)})`
                    : '● START REC'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    void toggleEstop(!estopActive);
                  }}
                  className={`w-full text-left px-3 py-2.5 ${
                    estopActive ? 'bg-[#E85D2A] text-[#0A0A09]' : 'text-[#E85D2A] hover:bg-[#0A0A09]'
                  }`}
                >
                  {estopActive ? 'RESET E-STOP' : 'ENGAGE E-STOP'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SUB-TAB I: LIVE WAVES */}
      {instrumentTab === 'waves' && (
        <div className="space-y-10">
          <OscilloscopeCanvas />

          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[rgba(242,239,233,0.14)]">
            <div className="pb-8 lg:pb-0 lg:pr-8">
              <StateReadout />
            </div>
            <div className="py-8 lg:py-0 lg:px-8">
              <BeltRing />
            </div>
            <div className="pt-8 lg:pt-0 lg:pl-8 space-y-5">
              <NlmsLadder variant="compact" />
              <AuditFeed />
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB II: DSP & ARTIFACT LAB */}
      {instrumentTab === 'dsp' && (
        <div className="space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-8">
              <DspLabCanvas />
            </div>
            <div className="lg:col-span-4 space-y-6">
              <NlmsLadder variant="full" />

              <div className="space-y-2 pt-2">
                <div className="mono-index text-[#B5B0A6]">ARTIFACT BENCHMARKS (REF)</div>
                <div className="space-y-1.5">
                  {ARTIFACT_BENCHMARKS.map((item) => {
                    const active = activePreset === item.preset;
                    return (
                      <button
                        key={item.preset}
                        type="button"
                        onClick={() => void injectSimulator(item.preset, 12)}
                        className={`w-full text-left px-3 py-2 rounded-[2px] border flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? 'border-[#F2EFE9] bg-[#111110] text-[#F2EFE9]'
                            : 'border-[rgba(242,239,233,0.16)] text-[#B5B0A6] hover:text-[#F2EFE9]'
                        }`}
                      >
                        <span className="mono-index">{item.label}</span>
                        <span className="mono-index text-[#9C988F]">{item.benchmark}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => void injectSimulator('BASELINE_CALM', 10)}
                  className="mono-index text-[#B5B0A6] hover:text-[#F2EFE9] underline underline-offset-4 pt-1"
                >
                  RESET TO CALM
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-[rgba(242,239,233,0.14)] pt-8">
            <div className="mono-index text-[#B5B0A6] mb-4">
              PROTOTYPE ALPHA VS. PRODUCTION BETA SPECIFICATION
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[rgba(242,239,233,0.14)] mono-index text-[#9C988F]">
                    <th className="py-3 pr-6">SUBSYSTEM</th>
                    <th className="py-3 pr-6">ALPHA PROTOTYPE</th>
                    <th className="py-3">PRODUCTION SPEC</th>
                  </tr>
                </thead>
                <tbody>
                  {ALPHA_VS_BETA_ROWS.map((row) => (
                    <tr
                      key={row.subsystem}
                      className="border-b border-[rgba(242,239,233,0.1)] text-[15px]"
                    >
                      <td className="py-3 pr-6 text-[#F2EFE9]">{row.subsystem}</td>
                      <td className="py-3 pr-6 font-mono text-xs text-[#B5B0A6]">{row.alpha}</td>
                      <td className="py-3 font-mono text-xs text-[#56CFE1]">{row.beta}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB III: SESSION ARCHIVE */}
      {instrumentTab === 'archive' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-4 border-t border-[rgba(242,239,233,0.14)]">
            <div className="flex items-center justify-between py-3 border-b border-[rgba(242,239,233,0.14)] mono-index">
              <span className="text-[#B5B0A6]">SAVED SESSIONS ({sessions.length})</span>
              <button
                type="button"
                onClick={() => void loadSessions()}
                className="text-[#B5B0A6] hover:text-[#F2EFE9]"
              >
                REFRESH
              </button>
            </div>

            <div
              data-lenis-prevent
              className="max-h-[460px] overflow-y-auto divide-y divide-[rgba(242,239,233,0.1)]"
            >
              {sessions.length === 0 ? (
                <div className="py-12 text-center mono-index text-[#9C988F]">
                  NO RECORDED SESSIONS. USE ● REC ABOVE.
                </div>
              ) : (
                sessions.map((s) => {
                  const selected = s.id === selectedId;
                  const confirming = confirmDeleteId === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className={`py-3.5 px-2 cursor-pointer transition-colors ${
                        selected ? 'bg-[#111110]' : 'hover:bg-[#111110]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-base text-[#F2EFE9] truncate">{s.name}</div>
                          <div className="mono-index text-[#9C988F] mt-1">
                            {new Date(s.startedAt).toLocaleString()} · {s.scenarioId}
                          </div>
                          <div className="mono-index text-[#B5B0A6] mt-1">
                            {s.sampleCount} PTS · {s.durationSec.toFixed(1)}S
                          </div>
                        </div>

                        {confirming ? (
                          <div
                            className="flex items-center gap-2 mono-index"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => void handleDelete(s.id)}
                              className="text-[#E85D2A] underline"
                            >
                              CONFIRM
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[#B5B0A6]"
                            >
                              CANCEL
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(s.id);
                            }}
                            className="mono-index text-[#9C988F] hover:text-[#E85D2A]"
                          >
                            DEL
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-6">
            {!detail ? (
              <div className="py-16 text-center mono-index text-[#9C988F] border-t border-b border-[rgba(242,239,233,0.14)]">
                SELECT A SESSION FROM THE ARCHIVE
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[rgba(242,239,233,0.14)]">
                  <div>
                    <div className="font-display text-3xl text-[#F2EFE9]">
                      {detail.summary.name}
                    </div>
                    <div className="mono-index text-[#9C988F] mt-1">{detail.summary.id}</div>
                  </div>
                  <div className="flex items-center gap-2 mono-index">
                    <button
                      type="button"
                      onClick={() => triggerDownload(detail.summary.id, 'csv')}
                      className="px-3 py-1.5 rounded-[2px] border border-[rgba(242,239,233,0.22)] text-[#F2EFE9] hover:border-[#F2EFE9]"
                    >
                      EXPORT CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => triggerDownload(detail.summary.id, 'json')}
                      className="px-3 py-1.5 rounded-[2px] border border-[rgba(242,239,233,0.22)] text-[#F2EFE9] hover:border-[#F2EFE9]"
                    >
                      EXPORT JSON
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 pb-4 border-b border-[rgba(242,239,233,0.14)] mono-index">
                  {[
                    { k: 'DURATION', v: `${detail.summary.durationSec.toFixed(1)}S` },
                    { k: 'AVG AMR', v: `${detail.summary.avgAmr.toFixed(2)}×` },
                    { k: 'PEAK BETA', v: `${detail.summary.peakBeta.toFixed(1)} a.u.` },
                    { k: 'SMR TRIG', v: `${detail.summary.smrTriggers}` },
                    { k: 'FATIGUE', v: `${detail.summary.fatigueWarnings}` },
                    { k: 'FREEZE', v: `${detail.summary.freezeEvents}` },
                    { k: 'LATENCY', v: `${detail.summary.avgLatencyMs.toFixed(1)}MS` },
                  ].map((item) => (
                    <div key={item.k}>
                      <div className="text-[#9C988F]">{item.k}</div>
                      <div className="text-[#F2EFE9] mt-1">{item.v}</div>
                    </div>
                  ))}
                </div>

                <ReplayCanvas frames={detail.telemetry} playIndex={playIndex} />

                <div className="flex flex-wrap items-center gap-4 mono-index">
                  <button
                    type="button"
                    disabled={detail.telemetry.length < 2}
                    onClick={() => {
                      if (playIndex >= detail.telemetry.length - 1) setPlayIndex(0);
                      setPlaying(!playing);
                    }}
                    className="px-3 py-1.5 rounded-[2px] border border-[rgba(242,239,233,0.25)] text-[#F2EFE9] disabled:opacity-40"
                  >
                    {playing ? 'PAUSE' : 'PLAY'}
                  </button>

                  <div className="flex items-center gap-2">
                    {([0.5, 1, 2, 4] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setSpeed(sp)}
                        className={`pb-0.5 border-b ${
                          speed === sp
                            ? 'text-[#F2EFE9] border-[#F2EFE9]'
                            : 'text-[#9C988F] border-transparent'
                        }`}
                      >
                        {sp}×
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 flex items-center min-w-[160px]">
                    <div className="pointer-events-none absolute left-0 right-0 h-1.5 top-1/2 -translate-y-1/2">
                      {eventMarkers.map((m) => (
                        <span
                          key={m.id}
                          style={{ left: `${m.pct}%` }}
                          className={`absolute top-0 bottom-0 w-1 ${
                            m.severity === 'CRITICAL' ? 'bg-[#E85D2A]' : 'bg-[#56CFE1]'
                          }`}
                        />
                      ))}
                    </div>
                    <input
                      type="range"
                      aria-label="Timeline scrubber"
                      min={0}
                      max={Math.max(0, detail.telemetry.length - 1)}
                      value={playIndex}
                      onChange={(e) => {
                        setPlaying(false);
                        setPlayIndex(Number(e.target.value));
                      }}
                      className="relative z-10 w-full editorial-range"
                    />
                  </div>

                  <span className="text-[#B5B0A6]">
                    {playIndex + 1}/{detail.telemetry.length}
                  </span>
                </div>

                <div
                  data-lenis-prevent
                  className="max-h-44 overflow-y-auto border-t border-b border-[rgba(242,239,233,0.14)] py-2 space-y-1 font-mono text-xs"
                >
                  {detail.events.length === 0 ? (
                    <div className="text-[#9C988F] py-4 text-center mono-index">
                      NO EVENTS IN RECORDING
                    </div>
                  ) : (
                    detail.events.map((evt) => {
                      const active = currentReplayFrame
                        ? evt.timestamp <= currentReplayFrame.timestamp
                        : true;
                      return (
                        <div
                          key={evt.id}
                          className={`flex items-start gap-3 py-1 transition-opacity ${
                            active ? 'opacity-100 text-[#F2EFE9]' : 'opacity-45 text-[#9C988F]'
                          }`}
                        >
                          <span className="tabular-nums shrink-0 text-[#9C988F]">
                            {new Date(evt.timestamp).toLocaleTimeString()}
                          </span>
                          <span className="shrink-0 text-[#56CFE1]">[{evt.severity}]</span>
                          <span>{evt.message}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tag Legend + Honest Arbitrary-Units Footer */}
      <div className="mt-12 pt-5 border-t border-[rgba(242,239,233,0.14)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 mono-index text-[#9C988F]">
          <span className="inline-flex items-center gap-2">
            <DataTag tag="LIVE" /> Measured on this device
          </span>
          <span className="inline-flex items-center gap-2">
            <DataTag tag="REF" /> Published lab reference
          </span>
          <span className="inline-flex items-center gap-2">
            <DataTag tag="TARGET" /> Design spec or goal
          </span>
          <span className="inline-flex items-center gap-2">
            <DataTag tag="MODELED" /> Projection with stated assumptions
          </span>
        </div>

        <div className="mono-index text-[#B5B0A6]">
          Prototype output is in arbitrary units. Not for clinical or safety-critical decisions.
        </div>
      </div>
    </section>
  );
};
