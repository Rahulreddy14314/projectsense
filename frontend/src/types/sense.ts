export type OperationalMode = 'SIMULATOR' | 'LIVE_SERIAL';

export type DecodingParadigm = 'SMR' | 'P300' | 'SSSEP';

export type OperationalState =
  | 'EMERGENCY_STOP'
  | 'HAPTIC_FIRST_PIVOT'
  | 'ARTIFACT_FREEZE'
  | 'HAZARD_ALERT'
  | 'PRE_FATIGUE_WARNING'
  | 'SMR_INTENT_TRIGGERED'
  | 'NOMINAL';

export type NlmsState =
  | 'NOMINAL'
  | 'ADAPTING'
  | 'HIGH_SUPPRESSION'
  | 'MAX_SUPPRESSION'
  | 'FROZEN';

export type EsiMode = 'SIMULATED_1KHZ_DRL' | 'ALPHA_ESTIMATED';

export type SimulatorPreset =
  | 'BASELINE_CALM'
  | 'EYES_CLOSED_ALPHA'
  | 'SMR_MOTOR_IMAGERY'
  | 'PRE_FATIGUE_DRIFT'
  | 'ARTIFACT_TAPPING'
  | 'ARTIFACT_JAW_CLENCH'
  | 'ARTIFACT_HEAD_NOD'
  | 'ARTIFACT_DISCONNECT';

export type HapticPattern =
  | 'DIRECTIONAL_HAZARD'
  | 'ASCENDING_FATIGUE_BURST'
  | 'INTENT_CONFIRM_DOUBLE_TAP'
  | 'VALVE_SEAL_PULSE';

export type ScenarioId =
  | 'HV_GRID'
  | 'MINING_EXCAVATOR'
  | 'AUTO_QA'
  | 'CHEM_VALVE'
  | 'WAREHOUSE_AMR';

export type AuditSeverity = 'INFO' | 'SUCCESS' | 'WARN' | 'CRITICAL';

export type AuditCategory =
  | 'SAFETY'
  | 'INTENT'
  | 'HAPTIC'
  | 'CALIBRATION'
  | 'HARDWARE'
  | 'DSP'
  | 'SYSTEM';

export interface BandValues {
  delta: number;
  alpha: number;
  beta: number;
  gamma: number;
}

export interface HapticNodeState {
  zone: number;
  label: string;
  angleDeg: number;
  active: boolean;
  intensity: number;
  freqHz: number;
  lastTriggeredAt: number;
}

export interface TelemetryFrame {
  timestamp: number;
  seq: number;
  source: 'SIMULATOR' | 'ESP32_SERIAL' | 'WEB_SERIAL';
  raw: BandValues;
  clean: BandValues;
  bandPct: BandValues;
  esiMv: number;
  esiMode: EsiMode;
  nlmsScale: number;
  nlmsMu: number;
  nlmsState: NlmsState;
  nlmsFrozen: boolean;
  hampelReplacedPct: number;
  attenuationDb: number;
  attenuationPct: number;
  focusScore: number;
  fatigueIndex: number;
  amr: number;
  state: OperationalState;
  latencyMs: number;
  hapticNodes: HapticNodeState[];
  esp32D2: boolean;
  esp32D25: boolean;
  activePreset?: SimulatorPreset;
}

export interface AuditEvent {
  id: string;
  timestamp: number;
  severity: AuditSeverity;
  category: AuditCategory;
  message: string;
  details?: Record<string, unknown>;
}

export interface SystemConfig {
  betaThreshold: number;
  fatigueThreshold: number;
  macEnabled: boolean;
  smoothingFactor: number;
  paradigm: DecodingParadigm;
  scenarioId: ScenarioId;
  hapticFirstPivot: boolean;
  privacyEnterpriseMode: boolean;
  lraMode: boolean;
}

export interface CalibrationStats {
  calibratedAt: number | null;
  baselineDelta: number;
  baselineAlpha: number;
  baselineBeta: number;
  baselineGamma: number;
  stdDevBeta: number;
  recommendedBetaThreshold: number;
}

export interface CalibrationProgressPayload {
  active: boolean;
  progressPct: number;
  secondsRemaining: number;
  result?: CalibrationStats;
}

export interface SerialPortInfo {
  path: string;
  manufacturer?: string;
  friendlyName?: string;
  vendorId?: string;
  productId?: string;
  isLikelyEsp32: boolean;
}

export interface ConnectionStatus {
  mode: OperationalMode;
  serialConnected: boolean;
  serialAvailable: boolean;
  portPath: string | null;
  baudRate: number;
  rxRateHz: number;
  error?: string;
  lastRawLine?: string;
  recentRawLines?: string[];
}

export interface SessionSummary {
  id: string;
  name: string;
  operatorId: string;
  scenarioId: ScenarioId;
  startedAt: number;
  endedAt: number | null;
  durationSec: number;
  sampleCount: number;
  avgAmr: number;
  peakBeta: number;
  smrTriggers: number;
  fatigueWarnings: number;
  freezeEvents: number;
  avgLatencyMs: number;
}

export interface SessionDetail {
  summary: SessionSummary;
  telemetry: TelemetryFrame[];
  events: AuditEvent[];
}

export interface ActiveSessionState {
  recording: boolean;
  sessionId: string | null;
  startedAt: number | null;
  sampleCount: number;
  name: string | null;
}

export interface InitSnapshotPayload {
  config: SystemConfig;
  connectionStatus: ConnectionStatus;
  calibration: CalibrationStats;
  activeSession: ActiveSessionState;
  estopActive: boolean;
  activePreset: SimulatorPreset;
  recentAuditLogs: AuditEvent[];
  hapticNodes: HapticNodeState[];
}

export type WsEnvelope =
  | { type: 'init_snapshot'; timestamp: number; payload: InitSnapshotPayload }
  | { type: 'telemetry'; timestamp: number; payload: TelemetryFrame }
  | { type: 'audit_event'; timestamp: number; payload: AuditEvent }
  | { type: 'calibration_progress'; timestamp: number; payload: CalibrationProgressPayload }
  | { type: 'connection_status'; timestamp: number; payload: ConnectionStatus }
  | { type: 'config_updated'; timestamp: number; payload: SystemConfig }
  | { type: 'session_status'; timestamp: number; payload: ActiveSessionState }
  | { type: 'estop_status'; timestamp: number; payload: { active: boolean } };

export type InstrumentTab = 'waves' | 'dsp' | 'archive';
