import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { WebSerialBridge } from '../services/webSerialFallback';
import { SenseWsClient } from '../services/wsClient';
import {
  ActiveSessionState,
  AuditEvent,
  BandValues,
  CalibrationProgressPayload,
  CalibrationStats,
  ConnectionStatus,
  HapticNodeState,
  HapticPattern,
  InstrumentTab,
  ScenarioId,
  SimulatorPreset,
  SystemConfig,
  TelemetryFrame,
  WsEnvelope,
} from '../types/sense';

export interface ToastItem {
  id: string;
  severity: 'info' | 'success' | 'warn' | 'error';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

const DEFAULT_CONFIG: SystemConfig = {
  betaThreshold: 80,
  fatigueThreshold: 72,
  macEnabled: true,
  smoothingFactor: 0.25,
  paradigm: 'SMR',
  scenarioId: 'HV_GRID',
  hapticFirstPivot: false,
  privacyEnterpriseMode: false,
  lraMode: true,
};

const DEFAULT_CONNECTION: ConnectionStatus = {
  mode: 'SIMULATOR',
  serialConnected: false,
  serialAvailable: true,
  portPath: null,
  baudRate: 115200,
  rxRateHz: 0,
  recentRawLines: [],
};

const DEFAULT_CALIBRATION: CalibrationStats = {
  calibratedAt: null,
  baselineDelta: 18.5,
  baselineAlpha: 32,
  baselineBeta: 42,
  baselineGamma: 15,
  stdDevBeta: 6.2,
  recommendedBetaThreshold: 80,
};

const DEFAULT_NODES: HapticNodeState[] = [
  { zone: 0, label: 'Front', angleDeg: 0, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 1, label: 'Front-Right', angleDeg: 45, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 2, label: 'Right', angleDeg: 90, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 3, label: 'Back-Right', angleDeg: 135, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 4, label: 'Back', angleDeg: 180, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 5, label: 'Back-Left', angleDeg: 225, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 6, label: 'Left', angleDeg: 270, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 7, label: 'Front-Left', angleDeg: 315, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
];

const RING_CAPACITY = 300;

function createZeroSeededFrames(count = RING_CAPACITY): TelemetryFrame[] {
  const now = Date.now();
  const frames: TelemetryFrame[] = new Array(count);
  const zeroBands: BandValues = { delta: 0, alpha: 0, beta: 0, gamma: 0 };
  for (let i = 0; i < count; i++) {
    frames[i] = {
      timestamp: now - (count - i) * 20,
      seq: 0,
      source: 'SIMULATOR',
      raw: zeroBands,
      clean: zeroBands,
      bandPct: { delta: 25, alpha: 25, beta: 25, gamma: 25 },
      esiMv: 1.8,
      esiMode: 'SIMULATED_1KHZ_DRL',
      nlmsScale: 1,
      nlmsMu: 0.06,
      nlmsState: 'NOMINAL',
      nlmsFrozen: false,
      hampelReplacedPct: 0.0,
      attenuationDb: 0.0,
      attenuationPct: 0.0,
      focusScore: 44.0,
      fatigueIndex: 18.5,
      amr: 1.0,
      state: 'NOMINAL',
      latencyMs: 8.6,
      hapticNodes: DEFAULT_NODES,
      esp32D2: false,
      esp32D25: false,
      activePreset: 'BASELINE_CALM',
    };
  }
  return frames;
}

interface SenseContextValue {
  instrumentTab: InstrumentTab;
  setInstrumentTab: (tab: InstrumentTab) => void;
  presentationMode: boolean;
  setPresentationMode: (v: boolean | ((prev: boolean) => boolean)) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (v: boolean | ((prev: boolean) => boolean)) => void;
  ringBufferRef: React.MutableRefObject<TelemetryFrame[]>;
  latestFrame: TelemetryFrame | null;
  config: SystemConfig;
  connectionStatus: ConnectionStatus;
  calibration: CalibrationStats;
  calibrationProgress: CalibrationProgressPayload | null;
  activeSession: ActiveSessionState;
  estopActive: boolean;
  activePreset: SimulatorPreset;
  auditLogs: AuditEvent[];
  clearAuditLogs: () => void;
  wsConnected: boolean;
  paused: boolean;
  setPaused: (v: boolean) => void;
  yAxisAuto: boolean;
  setYAxisAuto: (v: boolean) => void;
  hardwareModalOpen: boolean;
  setHardwareModalOpen: (v: boolean) => void;
  calibrationModalOpen: boolean;
  setCalibrationModalOpen: (v: boolean) => void;
  webSerialActive: boolean;
  webSerialInfo: string | null;
  webSerialError: string | null;
  webSerialPreviewLines: string[];
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  addToast: (
    severity: ToastItem['severity'],
    message: string,
    action?: { label: string; onClick: () => void },
  ) => void;
  updateConfig: (patch: Partial<SystemConfig>) => Promise<void>;
  setMode: (mode: 'SIMULATOR' | 'LIVE_SERIAL') => Promise<void>;
  injectSimulator: (preset: SimulatorPreset, durationSec?: number) => Promise<void>;
  triggerHapticNode: (zone: number, intensity?: number, durationMs?: number) => Promise<void>;
  triggerHapticPattern: (pattern: HapticPattern, angleDeg?: number) => Promise<void>;
  toggleEstop: (active: boolean) => Promise<void>;
  startCalibration: () => Promise<void>;
  toggleRecording: (scenarioId?: ScenarioId) => Promise<void>;
  connectWebSerial: (baudRate?: number) => Promise<void>;
  disconnectWebSerial: () => Promise<void>;
  registerArchiveOpener: (fn: () => void) => void;
}

const SenseContext = createContext<SenseContextValue | null>(null);

export const SenseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialSeed = useRef<TelemetryFrame[]>(createZeroSeededFrames(RING_CAPACITY));
  const ringBufferRef = useRef<TelemetryFrame[]>(initialSeed.current);
  const pausedRef = useRef(false);
  const lastUiPushRef = useRef(0);
  const lastStateRef = useRef<string>('NOMINAL');
  const webSerialActiveRef = useRef(false);
  const configRef = useRef<SystemConfig>(DEFAULT_CONFIG);
  const calibrationRef = useRef<CalibrationStats>(DEFAULT_CALIBRATION);
  const estopRef = useRef(false);
  const localSeqRef = useRef(0);
  const archiveOpenerRef = useRef<(() => void) | null>(null);

  const [instrumentTab, setInstrumentTab] = useState<InstrumentTab>('waves');
  const [presentationMode, setPresentationMode] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [latestFrame, setLatestFrame] = useState<TelemetryFrame | null>(
    initialSeed.current[initialSeed.current.length - 1] ?? null,
  );
  const [config, setConfig] = useState<SystemConfig>(DEFAULT_CONFIG);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(DEFAULT_CONNECTION);
  const [calibration, setCalibration] = useState<CalibrationStats>(DEFAULT_CALIBRATION);
  const [calibrationProgress, setCalibrationProgress] = useState<CalibrationProgressPayload | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveSessionState>({
    recording: false,
    sessionId: null,
    startedAt: null,
    sampleCount: 0,
    name: null,
  });
  const [estopActive, setEstopActive] = useState(false);
  const [activePreset, setActivePreset] = useState<SimulatorPreset>('BASELINE_CALM');
  const [auditLogs, setAuditLogs] = useState<AuditEvent[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [paused, setPausedState] = useState(false);
  const [yAxisAuto, setYAxisAuto] = useState(true);
  const [hardwareModalOpen, setHardwareModalOpen] = useState(false);
  const [calibrationModalOpen, setCalibrationModalOpen] = useState(false);

  const [webSerialActive, setWebSerialActive] = useState(false);
  const [webSerialInfo, setWebSerialInfo] = useState<string | null>(null);
  const [webSerialError, setWebSerialError] = useState<string | null>(null);
  const [webSerialPreviewLines, setWebSerialPreviewLines] = useState<string[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const webSerialRef = useRef<WebSerialBridge | null>(null);

  const registerArchiveOpener = useCallback((fn: () => void) => {
    archiveOpenerRef.current = fn;
  }, []);

  const addToast = useCallback(
    (
      severity: ToastItem['severity'],
      message: string,
      action?: { label: string; onClick: () => void },
    ) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          severity,
          message,
          actionLabel: action?.label,
          onAction: action?.onClick,
        },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 6000);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearAuditLogs = useCallback(() => {
    setAuditLogs([]);
  }, []);

  const setPaused = useCallback((v: boolean) => {
    pausedRef.current = v;
    setPausedState(v);
  }, []);

  const pushFrameToRingAndUi = useCallback((frame: TelemetryFrame) => {
    if (!pausedRef.current) {
      const buf = ringBufferRef.current;
      buf.push(frame);
      if (buf.length > RING_CAPACITY) {
        buf.shift();
      }
    }

    // Throttle React numeric readouts to ~16 Hz (62 ms)
    const now = performance.now();
    const stateChanged = frame.state !== lastStateRef.current;
    if (stateChanged || now - lastUiPushRef.current >= 62) {
      lastUiPushRef.current = now;
      lastStateRef.current = frame.state;
      setLatestFrame(frame);
      if (frame.activePreset) {
        setActivePreset(frame.activePreset);
      }
    }
  }, []);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    calibrationRef.current = calibration;
  }, [calibration]);

  useEffect(() => {
    estopRef.current = estopActive;
  }, [estopActive]);

  useEffect(() => {
    const client = new SenseWsClient({
      onStatusChange: (connected) => {
        setWsConnected(connected);
      },
      onMessage: (msg: WsEnvelope) => {
        switch (msg.type) {
          case 'init_snapshot': {
            setConfig(msg.payload.config);
            setConnectionStatus(msg.payload.connectionStatus);
            setCalibration(msg.payload.calibration);
            setActiveSession(msg.payload.activeSession);
            setEstopActive(Boolean(msg.payload.estopActive));
            setActivePreset(msg.payload.activePreset);
            setAuditLogs(msg.payload.recentAuditLogs);
            break;
          }
          case 'telemetry': {
            if (!webSerialActiveRef.current) {
              pushFrameToRingAndUi(msg.payload);
            }
            break;
          }
          case 'audit_event': {
            setAuditLogs((prev) => [msg.payload, ...prev].slice(0, 200));
            break;
          }
          case 'calibration_progress': {
            setCalibrationProgress(msg.payload);
            if (msg.payload.result) {
              setCalibration(msg.payload.result);
            }
            break;
          }
          case 'connection_status': {
            setConnectionStatus(msg.payload);
            break;
          }
          case 'config_updated': {
            setConfig(msg.payload);
            break;
          }
          case 'session_status': {
            setActiveSession(msg.payload);
            break;
          }
          case 'estop_status': {
            setEstopActive(Boolean(msg.payload.active));
            break;
          }
        }
      },
    });

    client.connect();
    return () => {
      client.dispose();
    };
  }, [pushFrameToRingAndUi]);

  useEffect(() => {
    const bridge = new WebSerialBridge({
      onStatus: (connected, info, error) => {
        webSerialActiveRef.current = connected;
        setWebSerialActive(connected);
        setWebSerialInfo(info ?? null);
        setWebSerialError(error ?? null);
      },
      onBands: (bands: BandValues, rawLine: string, esiMv?: number) => {
        setWebSerialPreviewLines((prev) => [rawLine, ...prev].slice(0, 12));
        const cfg = configRef.current;
        const cal = calibrationRef.current;
        const total = Math.max(1e-3, bands.delta + bands.alpha + bands.beta + bands.gamma);
        const liveEsi = esiMv ?? 2.4;
        const nlmsFrozen = liveEsi > 80;
        const focus = Math.min(
          100,
          Math.max(5, (bands.beta / (bands.alpha + bands.delta + 1e-3) / 2.2) * 100),
        );
        const fatigue = Math.min(
          100,
          Math.max(4, (((bands.delta + 0.8 * bands.alpha) / (bands.beta + 1e-3) - 0.55) / 5.2) * 100),
        );
        const amr = Number((bands.alpha / Math.max(1, cal.baselineAlpha)).toFixed(2));
        localSeqRef.current += 1;

        const frame: TelemetryFrame = {
          timestamp: Date.now(),
          seq: localSeqRef.current,
          source: 'WEB_SERIAL',
          raw: bands,
          clean: bands,
          bandPct: {
            delta: Number(((bands.delta / total) * 100).toFixed(1)),
            alpha: Number(((bands.alpha / total) * 100).toFixed(1)),
            beta: Number(((bands.beta / total) * 100).toFixed(1)),
            gamma: Number(((bands.gamma / total) * 100).toFixed(1)),
          },
          esiMv: liveEsi,
          esiMode: esiMv !== undefined ? 'SIMULATED_1KHZ_DRL' : 'ALPHA_ESTIMATED',
          nlmsScale: nlmsFrozen ? 0 : liveEsi > 10 ? 10 : 1,
          nlmsMu: nlmsFrozen ? 0 : liveEsi > 10 ? 0.6 : 0.06,
          nlmsState: nlmsFrozen ? 'FROZEN' : liveEsi > 10 ? 'HIGH_SUPPRESSION' : 'NOMINAL',
          nlmsFrozen,
          hampelReplacedPct: 0.0,
          attenuationDb: 0,
          attenuationPct: 0,
          focusScore: Number(focus.toFixed(1)),
          fatigueIndex: Number(fatigue.toFixed(1)),
          amr,
          state: estopRef.current
            ? 'EMERGENCY_STOP'
            : nlmsFrozen
              ? 'ARTIFACT_FREEZE'
              : bands.beta >= cfg.betaThreshold
                ? 'SMR_INTENT_TRIGGERED'
                : 'NOMINAL',
          latencyMs: cfg.lraMode ? 9.4 : 38.2,
          hapticNodes: DEFAULT_NODES,
          esp32D2: bands.beta >= cfg.betaThreshold,
          esp32D25: bands.beta >= cfg.betaThreshold,
        };
        pushFrameToRingAndUi(frame);
      },
    });

    webSerialRef.current = bridge;
    return () => {
      void bridge.disconnect();
    };
  }, [pushFrameToRingAndUi]);

  const updateConfig = useCallback(
    async (patch: Partial<SystemConfig>) => {
      setConfig((prev) => ({ ...prev, ...patch }));
      try {
        const updated = await apiClient.updateConfig(patch);
        setConfig(updated);
      } catch (err) {
        addToast('error', `Config update failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [addToast],
  );

  const setMode = useCallback(
    async (mode: 'SIMULATOR' | 'LIVE_SERIAL') => {
      try {
        const res = await apiClient.setMode(mode);
        setConnectionStatus(res.status);
      } catch (err) {
        addToast('error', `Mode switch failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [addToast],
  );

  const injectSimulator = useCallback(
    async (preset: SimulatorPreset, durationSec = 10) => {
      try {
        setActivePreset(preset);
        await apiClient.injectSimulator(preset, durationSec);
      } catch (err) {
        addToast('error', `Simulator injection failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [addToast],
  );

  const triggerHapticNode = useCallback(
    async (zone: number, intensity = 88, durationMs = 240) => {
      if (webSerialActiveRef.current && webSerialRef.current) {
        void webSerialRef.current.sendCommand(`ZONE:${zone}:${intensity}`);
        void webSerialRef.current.sendCommand('HAPTIC:1');
      }
      try {
        await apiClient.triggerHapticNode(zone, intensity, durationMs);
      } catch (err) {
        addToast('error', `Haptic trigger failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [addToast],
  );

  const triggerHapticPattern = useCallback(
    async (pattern: HapticPattern, angleDeg = 0) => {
      if (webSerialActiveRef.current && webSerialRef.current) {
        const cmdMap: Record<HapticPattern, string> = {
          DIRECTIONAL_HAZARD: 'PATTERN:HAZARD',
          ASCENDING_FATIGUE_BURST: 'PATTERN:FATIGUE',
          INTENT_CONFIRM_DOUBLE_TAP: 'PATTERN:CONFIRM',
          VALVE_SEAL_PULSE: 'PATTERN:CONFIRM',
        };
        void webSerialRef.current.sendCommand(cmdMap[pattern]);
      }
      try {
        await apiClient.triggerHapticPattern(pattern, angleDeg);
      } catch (err) {
        addToast('error', `Pattern trigger failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [addToast],
  );

  const toggleEstop = useCallback(
    async (active: boolean) => {
      if (webSerialActiveRef.current && webSerialRef.current && active) {
        void webSerialRef.current.sendCommand('PATTERN:STOP');
        void webSerialRef.current.sendCommand('HAPTIC:0');
      }
      try {
        await apiClient.setEstop(active);
        setEstopActive(active);
        addToast(
          active ? 'error' : 'info',
          active ? 'E-STOP engaged — haptic bus halted' : 'E-STOP released — armed',
        );
      } catch (err) {
        addToast('error', `E-STOP command failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [addToast],
  );

  const startCalibration = useCallback(async () => {
    try {
      await apiClient.startCalibration();
    } catch (err) {
      addToast('error', `Calibration start failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [addToast]);

  const toggleRecording = useCallback(
    async (scenarioId?: ScenarioId) => {
      try {
        if (activeSession.recording) {
          const res = await apiClient.stopSession();
          if (res.summary) {
            addToast('success', `Session saved · ${res.summary.sampleCount} frames`, {
              label: 'Open in Archive →',
              onClick: () => {
                setInstrumentTab('archive');
                archiveOpenerRef.current?.();
              },
            });
          }
        } else {
          await apiClient.startSession({
            scenarioId: scenarioId ?? configRef.current.scenarioId,
            operatorId: 'OP-01',
          });
          addToast('info', 'Recording telemetry to NDJSON');
        }
      } catch (err) {
        addToast('error', `Recording error: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [activeSession.recording, addToast],
  );

  const connectWebSerial = useCallback(
    async (baudRate = 115200) => {
      if (!webSerialRef.current) return;
      try {
        await webSerialRef.current.connect(baudRate);
        addToast('success', `Direct Web Serial connected @ ${baudRate} baud`);
      } catch (err) {
        addToast('error', err instanceof Error ? err.message : 'Web Serial connection failed');
      }
    },
    [addToast],
  );

  const disconnectWebSerial = useCallback(async () => {
    if (!webSerialRef.current) return;
    await webSerialRef.current.disconnect();
    addToast('info', 'Direct Web Serial disconnected');
  }, [addToast]);

  return (
    <SenseContext.Provider
      value={{
        instrumentTab,
        setInstrumentTab,
        presentationMode,
        setPresentationMode,
        commandPaletteOpen,
        setCommandPaletteOpen,
        ringBufferRef,
        latestFrame,
        config,
        connectionStatus,
        calibration,
        calibrationProgress,
        activeSession,
        estopActive,
        activePreset,
        auditLogs,
        clearAuditLogs,
        wsConnected,
        paused,
        setPaused,
        yAxisAuto,
        setYAxisAuto,
        hardwareModalOpen,
        setHardwareModalOpen,
        calibrationModalOpen,
        setCalibrationModalOpen,
        webSerialActive,
        webSerialInfo,
        webSerialError,
        webSerialPreviewLines,
        toasts,
        dismissToast,
        addToast,
        updateConfig,
        setMode,
        injectSimulator,
        triggerHapticNode,
        triggerHapticPattern,
        toggleEstop,
        startCalibration,
        toggleRecording,
        connectWebSerial,
        disconnectWebSerial,
        registerArchiveOpener,
      }}
    >
      {children}
    </SenseContext.Provider>
  );
};

export function useSense(): SenseContextValue {
  const ctx = useContext(SenseContext);
  if (!ctx) {
    throw new Error('useSense must be used inside SenseProvider');
  }
  return ctx;
}
