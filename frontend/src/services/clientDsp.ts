import {
  ActiveSessionState,
  AuditCategory,
  AuditEvent,
  AuditSeverity,
  BandValues,
  CalibrationProgressPayload,
  CalibrationStats,
  EsiMode,
  HapticNodeState,
  HapticPattern,
  NlmsState,
  OperationalState,
  ScenarioId,
  SessionDetail,
  SessionSummary,
  SimulatorPreset,
  SystemConfig,
  TelemetryFrame,
} from '../types/sense';

const NODE_DEFS: Array<{ zone: number; label: string; angleDeg: number }> = [
  { zone: 0, label: 'Front', angleDeg: 0 },
  { zone: 1, label: 'Front-Right', angleDeg: 45 },
  { zone: 2, label: 'Right', angleDeg: 90 },
  { zone: 3, label: 'Back-Right', angleDeg: 135 },
  { zone: 4, label: 'Back', angleDeg: 180 },
  { zone: 5, label: 'Back-Left', angleDeg: 225 },
  { zone: 6, label: 'Left', angleDeg: 270 },
  { zone: 7, label: 'Front-Left', angleDeg: 315 },
];

const HAMPEL_WINDOW_SIZE = 25;
const HAMPEL_RATE_WINDOW = 200;
const FATIGUE_ROLLING_WINDOW = 150;
const NLMS_TAPS = 64;
const NLMS_MU0 = 0.06;
const NLMS_EPSILON = 0.001;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface ClientAuditCallback {
  (
    severity: AuditSeverity,
    category: AuditCategory,
    message: string,
    details?: Record<string, unknown>,
  ): void;
}

export class ClientHapticEngine {
  private nodes: HapticNodeState[];
  private nodeTimers: Map<number, number> = new Map();
  private sequenceTimers: Set<number> = new Set();
  private d2Timer: number | null = null;
  private d25Timer: number | null = null;
  private esp32D2 = false;
  private esp32D25 = false;
  private estopActive = false;
  private onSerialCommand?: (cmd: string) => void;
  private onAuditEvent?: ClientAuditCallback;

  constructor(opts: { onSerialCommand?: (cmd: string) => void; onAuditEvent?: ClientAuditCallback } = {}) {
    this.onSerialCommand = opts.onSerialCommand;
    this.onAuditEvent = opts.onAuditEvent;
    this.nodes = NODE_DEFS.map((def) => ({
      zone: def.zone,
      label: def.label,
      angleDeg: def.angleDeg,
      active: false,
      intensity: 0,
      freqHz: 175,
      lastTriggeredAt: 0,
    }));
  }

  public isEstopActive(): boolean {
    return this.estopActive;
  }

  public setEstop(active: boolean): void {
    this.estopActive = active;
    if (active) {
      this.haltAll();
      this.onSerialCommand?.('PATTERN:STOP');
      this.onSerialCommand?.('HAPTIC:0');
    }
  }

  public haltAll(): void {
    for (const timer of this.nodeTimers.values()) {
      window.clearTimeout(timer);
    }
    this.nodeTimers.clear();

    for (const timer of this.sequenceTimers) {
      window.clearTimeout(timer);
    }
    this.sequenceTimers.clear();

    if (this.d2Timer !== null) {
      window.clearTimeout(this.d2Timer);
      this.d2Timer = null;
    }
    if (this.d25Timer !== null) {
      window.clearTimeout(this.d25Timer);
      this.d25Timer = null;
    }

    for (const node of this.nodes) {
      node.active = false;
      node.intensity = 0;
    }
    this.esp32D2 = false;
    this.esp32D25 = false;
  }

  public getNodes(): HapticNodeState[] {
    return this.nodes.map((n) => ({ ...n }));
  }

  public getMirrorPins(): { esp32D2: boolean; esp32D25: boolean } {
    return {
      esp32D2: this.esp32D2,
      esp32D25: this.esp32D25,
    };
  }

  public triggerNode(
    zone: number,
    intensity = 85,
    durationMs = 220,
    freqHz = 175,
    suppressAudit = false,
  ): boolean {
    if (this.estopActive) return false;
    const normalizedZone = ((Math.round(zone) % 8) + 8) % 8;
    const clampedIntensity = Math.max(0, Math.min(100, Math.round(intensity)));
    const clampedDuration = Math.max(20, Math.min(2000, Math.round(durationMs)));

    const node = this.nodes[normalizedZone];
    node.active = clampedIntensity > 0;
    node.intensity = clampedIntensity;
    node.freqHz = freqHz;
    node.lastTriggeredAt = Date.now();

    const existing = this.nodeTimers.get(normalizedZone);
    if (existing !== undefined) window.clearTimeout(existing);

    const timer = window.setTimeout(() => {
      node.active = false;
      node.intensity = 0;
      this.nodeTimers.delete(normalizedZone);
    }, clampedDuration);
    this.nodeTimers.set(normalizedZone, timer);

    this.pulseAlphaPins(clampedDuration);
    this.onSerialCommand?.(`ZONE:${normalizedZone}:${clampedIntensity}`);
    this.onSerialCommand?.('HAPTIC:1');

    if (!suppressAudit) {
      this.onAuditEvent?.(
        'INFO',
        'HAPTIC',
        `LRA Node N${normalizedZone} (${node.label}) pulsed @ ${clampedIntensity}% (${freqHz} Hz, ${clampedDuration} ms)`,
        { zone: normalizedZone, intensity: clampedIntensity, durationMs: clampedDuration, freqHz },
      );
    }
    return true;
  }

  public triggerPattern(pattern: HapticPattern, angleDeg = 0): boolean {
    if (this.estopActive) {
      this.onAuditEvent?.('WARN', 'SAFETY', `Blocked haptic pattern ${pattern} — EMERGENCY STOP active.`);
      return false;
    }

    switch (pattern) {
      case 'DIRECTIONAL_HAZARD': {
        const normalizedAngle = ((angleDeg % 360) + 360) % 360;
        const primary = Math.round(normalizedAngle / 45) % 8;
        const leftFlank = (primary + 7) % 8;
        const rightFlank = (primary + 1) % 8;

        this.triggerNode(primary, 96, 260, 175, true);
        this.triggerNode(leftFlank, 45, 220, 175, true);
        this.triggerNode(rightFlank, 45, 220, 175, true);

        this.scheduleStep(310, () => {
          this.triggerNode(primary, 100, 260, 175, true);
          this.triggerNode(leftFlank, 48, 220, 175, true);
          this.triggerNode(rightFlank, 48, 220, 175, true);
        });

        this.onSerialCommand?.('PATTERN:HAZARD');
        this.onAuditEvent?.(
          'WARN',
          'HAPTIC',
          `DIRECTIONAL_HAZARD @ ${Math.round(normalizedAngle)}° → Primary N${primary} (${this.nodes[primary].label}) + Flanks N${leftFlank}/N${rightFlank}`,
          { pattern, angleDeg: normalizedAngle, primary, flanks: [leftFlank, rightFlank] },
        );
        return true;
      }

      case 'ASCENDING_FATIGUE_BURST': {
        const stepMs = 55;
        for (let sweep = 0; sweep < 2; sweep++) {
          for (let i = 0; i < 8; i++) {
            const delay = (sweep * 8 + i) * stepMs;
            this.scheduleStep(delay, () => {
              this.triggerNode(i, 70 + sweep * 15, 110, 175, true);
            });
          }
        }
        this.onSerialCommand?.('PATTERN:FATIGUE');
        this.onAuditEvent?.('WARN', 'HAPTIC', 'ASCENDING_FATIGUE_BURST wakefulness sweep triggered');
        return true;
      }

      case 'INTENT_CONFIRM_DOUBLE_TAP': {
        this.triggerNode(0, 92, 110, 175, true);
        this.scheduleStep(160, () => {
          this.triggerNode(0, 96, 130, 175, true);
        });
        this.onSerialCommand?.('PATTERN:CONFIRM');
        return true;
      }

      case 'VALVE_SEAL_PULSE': {
        for (let i = 0; i < 8; i++) {
          this.triggerNode(i, 82, 240, 175, true);
        }
        this.onSerialCommand?.('PATTERN:CONFIRM');
        return true;
      }
    }
  }

  private pulseAlphaPins(durationMs: number): void {
    this.esp32D2 = true;
    this.esp32D25 = true;
    if (this.d2Timer !== null) window.clearTimeout(this.d2Timer);
    if (this.d25Timer !== null) window.clearTimeout(this.d25Timer);

    const safeDur = Math.max(80, Math.min(1000, durationMs));
    this.d2Timer = window.setTimeout(() => {
      this.esp32D2 = false;
      this.d2Timer = null;
    }, safeDur);
    this.d25Timer = window.setTimeout(() => {
      this.esp32D25 = false;
      this.d25Timer = null;
    }, safeDur);
  }

  private scheduleStep(delayMs: number, fn: () => void): void {
    const timer = window.setTimeout(() => {
      this.sequenceTimers.delete(timer);
      if (!this.estopActive) fn();
    }, delayMs);
    this.sequenceTimers.add(timer);
  }
}

export interface ClientDspSample {
  timestamp: number;
  source: 'SIMULATOR' | 'ESP32_SERIAL' | 'WEB_SERIAL';
  raw: BandValues;
  artifactComponent?: BandValues;
  esiMv?: number;
  esiMode?: EsiMode;
  activePreset?: SimulatorPreset;
}

export class ClientDspEngine {
  private seq = 0;
  private config: SystemConfig;
  private hapticEngine: ClientHapticEngine;
  private onAuditEvent?: ClientAuditCallback;
  private onCalibrationProgress?: (payload: CalibrationProgressPayload) => void;

  private hampelBuffers: Record<keyof BandValues, number[]> = {
    delta: [],
    alpha: [],
    beta: [],
    gamma: [],
  };
  private hampelReplacementHistory: number[] = [];

  private nlmsRefBuffer: Record<keyof BandValues, number[]> = {
    delta: new Array(NLMS_TAPS).fill(0),
    alpha: new Array(NLMS_TAPS).fill(0),
    beta: new Array(NLMS_TAPS).fill(0),
    gamma: new Array(NLMS_TAPS).fill(0),
  };
  private nlmsWeights: Record<keyof BandValues, number[]> = {
    delta: new Array(NLMS_TAPS).fill(0),
    alpha: new Array(NLMS_TAPS).fill(0),
    beta: new Array(NLMS_TAPS).fill(0),
    gamma: new Array(NLMS_TAPS).fill(0),
  };

  private smoothedClean: BandValues | null = null;
  private prevRawForSlew: BandValues | null = null;
  private estimatedEsiMv = 2.0;

  private fatigueRatioBuffer: number[] = [];
  private smoothedFocus = 50;
  private smoothedFatigue = 22;

  private hazardAlertUntil = 0;
  private fatigueAboveThresholdSince: number | null = null;
  private lastFatigueBurstAt = 0;
  private lastSmrTriggerAt = 0;
  private smrTriggeredUntil = 0;
  private prevNlmsFrozen = false;

  private calibration: CalibrationStats = {
    calibratedAt: null,
    baselineDelta: 18.5,
    baselineAlpha: 32.0,
    baselineBeta: 42.0,
    baselineGamma: 15.0,
    stdDevBeta: 6.2,
    recommendedBetaThreshold: 80.0,
  };
  private calibrating = false;
  private calibrationStartAt = 0;
  private calibrationSamples: BandValues[] = [];
  private lastCalibrationEmitAt = 0;

  constructor(
    config: SystemConfig,
    hapticEngine: ClientHapticEngine,
    callbacks: {
      onAuditEvent?: ClientAuditCallback;
      onCalibrationProgress?: (payload: CalibrationProgressPayload) => void;
    } = {},
  ) {
    this.config = { ...config };
    this.hapticEngine = hapticEngine;
    this.onAuditEvent = callbacks.onAuditEvent;
    this.onCalibrationProgress = callbacks.onCalibrationProgress;
  }

  public resetFilterHistory(): void {
    this.hampelBuffers = { delta: [], alpha: [], beta: [], gamma: [] };
    this.hampelReplacementHistory = [];
    this.smoothedClean = null;
    this.prevRawForSlew = null;
    this.estimatedEsiMv = 2.0;
    this.fatigueRatioBuffer = [];
  }

  public updateConfig(patch: Partial<SystemConfig>): SystemConfig {
    this.config = { ...this.config, ...patch };
    return { ...this.config };
  }

  public setCalibration(cal: CalibrationStats): void {
    this.calibration = { ...cal };
  }

  public startCalibration(): void {
    this.calibrating = true;
    this.calibrationStartAt = Date.now();
    this.calibrationSamples = [];
    this.lastCalibrationEmitAt = 0;
    this.onAuditEvent?.(
      'INFO',
      'CALIBRATION',
      '5-second resting baseline calibration started — operator instructed to remain calm with eyes open.',
    );
    this.onCalibrationProgress?.({
      active: true,
      progressPct: 0,
      secondsRemaining: 5.0,
    });
  }

  public triggerHazardAlert(angleDeg: number, durationMs = 1500): void {
    this.hazardAlertUntil = Date.now() + durationMs;
    this.hapticEngine.triggerPattern('DIRECTIONAL_HAZARD', angleDeg);
  }

  public processSample(input: ClientDspSample): TelemetryFrame {
    const tStart = performance.now();
    this.seq += 1;

    let esiMv = input.esiMv;
    let esiMode: EsiMode = input.esiMode ?? 'SIMULATED_1KHZ_DRL';
    if (esiMv === undefined) {
      esiMode = 'ALPHA_ESTIMATED';
      esiMv = this.estimateAlphaEsi(input.raw);
    }

    const { scale: nlmsScale, mu: nlmsMu, nlmsState } = this.computeNlmsLadder(esiMv);
    const nlmsFrozen = nlmsState === 'FROZEN';

    if (nlmsFrozen && !this.prevNlmsFrozen) {
      this.onAuditEvent?.(
        'CRITICAL',
        'SAFETY',
        `Electrode disconnect protection triggered (ESI ${esiMv.toFixed(1)} mV > 80 mV) — 64-tap NLMS FROZEN, haptic triggers locked.`,
        { esiMv },
      );
    } else if (!nlmsFrozen && this.prevNlmsFrozen) {
      this.onAuditEvent?.(
        'SUCCESS',
        'DSP',
        `Electrode contact restored (ESI ${esiMv.toFixed(1)} mV <= 80 mV) — 64-tap NLMS adaptation resumed.`,
        { esiMv },
      );
    }
    this.prevNlmsFrozen = nlmsFrozen;

    const raw: BandValues = {
      delta: Math.max(0, input.raw.delta),
      alpha: Math.max(0, input.raw.alpha),
      beta: Math.max(0, input.raw.beta),
      gamma: Math.max(0, input.raw.gamma),
    };

    let filtered: BandValues;
    let hampelReplacedThisSample = 0;
    if (this.config.macEnabled) {
      const nlmsOut = this.apply64TapNlms(raw, input.artifactComponent, nlmsMu, nlmsFrozen, esiMv);
      const hampelOut = this.applyHampelFilter(nlmsOut);
      filtered = hampelOut.clean;
      hampelReplacedThisSample = hampelOut.replacedCount > 0 ? 1 : 0;
    } else {
      const bands: Array<keyof BandValues> = ['delta', 'alpha', 'beta', 'gamma'];
      for (const b of bands) {
        this.hampelBuffers[b].push(raw[b]);
        if (this.hampelBuffers[b].length > HAMPEL_WINDOW_SIZE) this.hampelBuffers[b].shift();
      }
      filtered = { ...raw };
    }

    this.hampelReplacementHistory.push(hampelReplacedThisSample);
    if (this.hampelReplacementHistory.length > HAMPEL_RATE_WINDOW) {
      this.hampelReplacementHistory.shift();
    }
    const hampelReplacedPct =
      (this.hampelReplacementHistory.reduce((acc, v) => acc + v, 0) /
        this.hampelReplacementHistory.length) *
      100;

    const alphaSmooth = clamp(1 - this.config.smoothingFactor * 0.75, 0.25, 1.0);
    if (!this.smoothedClean) {
      this.smoothedClean = { ...filtered };
    } else {
      this.smoothedClean = {
        delta: this.smoothedClean.delta + alphaSmooth * (filtered.delta - this.smoothedClean.delta),
        alpha: this.smoothedClean.alpha + alphaSmooth * (filtered.alpha - this.smoothedClean.alpha),
        beta: this.smoothedClean.beta + alphaSmooth * (filtered.beta - this.smoothedClean.beta),
        gamma: this.smoothedClean.gamma + alphaSmooth * (filtered.gamma - this.smoothedClean.gamma),
      };
    }

    const clean: BandValues = {
      delta: Number(this.smoothedClean.delta.toFixed(2)),
      alpha: Number(this.smoothedClean.alpha.toFixed(2)),
      beta: Number(this.smoothedClean.beta.toFixed(2)),
      gamma: Number(this.smoothedClean.gamma.toFixed(2)),
    };

    const rawEnergy = raw.delta + raw.alpha + raw.beta + raw.gamma + 1e-6;
    const cleanEnergy = clean.delta + clean.alpha + clean.beta + clean.gamma + 1e-6;
    let attenuationPct = 0;
    let attenuationDb = 0;
    if (this.config.macEnabled && input.artifactComponent) {
      const artEnergy =
        Math.abs(input.artifactComponent.delta) +
        Math.abs(input.artifactComponent.alpha) +
        Math.abs(input.artifactComponent.beta) +
        Math.abs(input.artifactComponent.gamma);
      if (artEnergy > 1) {
        const residual = Math.max(0.5, Math.abs(cleanEnergy - (rawEnergy - artEnergy)));
        const suppressed = Math.max(0, artEnergy - residual);
        attenuationPct = clamp((suppressed / artEnergy) * 100, 0, 99.5);
        attenuationDb = clamp(10 * Math.log10(artEnergy / Math.max(0.5, residual)), 0, 24);
      }
    } else if (this.config.macEnabled && rawEnergy > cleanEnergy + 2) {
      const diff = rawEnergy - cleanEnergy;
      attenuationPct = clamp((diff / rawEnergy) * 100, 0, 98);
      attenuationDb = clamp(10 * Math.log10(rawEnergy / cleanEnergy), 0, 22);
    }

    const totalClean = Math.max(1e-3, clean.delta + clean.alpha + clean.beta + clean.gamma);
    const bandPct: BandValues = {
      delta: Number(((clean.delta / totalClean) * 100).toFixed(1)),
      alpha: Number(((clean.alpha / totalClean) * 100).toFixed(1)),
      beta: Number(((clean.beta / totalClean) * 100).toFixed(1)),
      gamma: Number(((clean.gamma / totalClean) * 100).toFixed(1)),
    };

    const rawFocusRatio = clean.beta / (clean.alpha + clean.delta + 1e-3);
    const targetFocus = clamp((rawFocusRatio / 2.2) * 100, 5, 100);
    this.smoothedFocus = this.smoothedFocus + 0.12 * (targetFocus - this.smoothedFocus);

    const instantFatigueRatio = (clean.delta + 0.8 * clean.alpha) / (clean.beta + 1e-3);
    this.fatigueRatioBuffer.push(instantFatigueRatio);
    if (this.fatigueRatioBuffer.length > FATIGUE_ROLLING_WINDOW) {
      this.fatigueRatioBuffer.shift();
    }
    const avgFatigueRatio =
      this.fatigueRatioBuffer.reduce((a, b) => a + b, 0) / this.fatigueRatioBuffer.length;
    const targetFatigue = clamp(((avgFatigueRatio - 0.55) / 5.2) * 100, 4, 100);
    this.smoothedFatigue = this.smoothedFatigue + 0.08 * (targetFatigue - this.smoothedFatigue);

    const focusScore = Number(this.smoothedFocus.toFixed(1));
    const fatigueIndex = Number(this.smoothedFatigue.toFixed(1));
    const amr = Number((clean.alpha / Math.max(1, this.calibration.baselineAlpha)).toFixed(2));

    this.handleCalibrationTick(input.timestamp, clean);

    const now = input.timestamp;
    let state: OperationalState = 'NOMINAL';
    if (this.hapticEngine.isEstopActive()) {
      state = 'EMERGENCY_STOP';
    } else if (this.config.hapticFirstPivot) {
      state = now < this.hazardAlertUntil ? 'HAZARD_ALERT' : 'HAPTIC_FIRST_PIVOT';
    } else if (nlmsFrozen) {
      state = 'ARTIFACT_FREEZE';
      this.fatigueAboveThresholdSince = null;
    } else if (now < this.hazardAlertUntil) {
      state = 'HAZARD_ALERT';
    } else {
      if (fatigueIndex >= this.config.fatigueThreshold) {
        if (this.fatigueAboveThresholdSince === null) this.fatigueAboveThresholdSince = now;
        if (now - this.fatigueAboveThresholdSince >= 2000) {
          state = 'PRE_FATIGUE_WARNING';
          if (now - this.lastFatigueBurstAt >= 4500) {
            this.lastFatigueBurstAt = now;
            this.hapticEngine.triggerPattern('ASCENDING_FATIGUE_BURST');
            this.onAuditEvent?.(
              'WARN',
              'SAFETY',
              `Pre-Fatigue Risk sustained (${fatigueIndex.toFixed(0)}% >= ${this.config.fatigueThreshold}%) — ascending wakefulness burst triggered.`,
              { fatigueIndex, amr },
            );
          }
        }
      } else {
        this.fatigueAboveThresholdSince = null;
      }

      if (state === 'NOMINAL' && clean.beta >= this.config.betaThreshold) {
        if (now - this.lastSmrTriggerAt >= 1800) {
          this.lastSmrTriggerAt = now;
          this.smrTriggeredUntil = now + 900;
          const pattern =
            this.config.scenarioId === 'CHEM_VALVE'
              ? 'VALVE_SEAL_PULSE'
              : 'INTENT_CONFIRM_DOUBLE_TAP';
          this.hapticEngine.triggerPattern(pattern);
          this.onAuditEvent?.(
            'SUCCESS',
            'INTENT',
            `${this.config.paradigm} Intent Triggered (Beta ${clean.beta.toFixed(1)} >= ${this.config.betaThreshold.toFixed(1)}) → ${pattern}`,
            { paradigm: this.config.paradigm, beta: clean.beta, threshold: this.config.betaThreshold },
          );
        }
        if (now < this.smrTriggeredUntil) state = 'SMR_INTENT_TRIGGERED';
      } else if (state === 'NOMINAL' && now < this.smrTriggeredUntil) {
        state = 'SMR_INTENT_TRIGGERED';
      }
    }

    const processingMs = performance.now() - tStart;
    const actuationRiseMs = this.config.lraMode ? 6.5 : 35.0;
    const transportJitterMs = input.source === 'SIMULATOR' ? 2.1 : 4.2;
    const latencyMs = Number((processingMs + actuationRiseMs + transportJitterMs).toFixed(2));
    const pins = this.hapticEngine.getMirrorPins();

    return {
      timestamp: now,
      seq: this.seq,
      source: input.source,
      raw: {
        delta: Number(raw.delta.toFixed(2)),
        alpha: Number(raw.alpha.toFixed(2)),
        beta: Number(raw.beta.toFixed(2)),
        gamma: Number(raw.gamma.toFixed(2)),
      },
      clean,
      bandPct,
      esiMv: Number(esiMv.toFixed(2)),
      esiMode,
      nlmsScale,
      nlmsMu,
      nlmsState,
      nlmsFrozen,
      hampelReplacedPct: Number(hampelReplacedPct.toFixed(2)),
      attenuationDb: Number(attenuationDb.toFixed(2)),
      attenuationPct: Number(attenuationPct.toFixed(1)),
      focusScore,
      fatigueIndex,
      amr,
      state,
      latencyMs,
      hapticNodes: this.hapticEngine.getNodes(),
      esp32D2: pins.esp32D2,
      esp32D25: pins.esp32D25,
      activePreset: input.activePreset,
    };
  }

  private estimateAlphaEsi(raw: BandValues): number {
    if (!this.prevRawForSlew) {
      this.prevRawForSlew = { ...raw };
      return 2.2;
    }
    const slew =
      Math.abs(raw.delta - this.prevRawForSlew.delta) +
      Math.abs(raw.alpha - this.prevRawForSlew.alpha) +
      Math.abs(raw.beta - this.prevRawForSlew.beta) +
      Math.abs(raw.gamma - this.prevRawForSlew.gamma);
    this.prevRawForSlew = { ...raw };

    const railHit =
      raw.delta > 380 ||
      raw.alpha > 380 ||
      raw.beta > 380 ||
      raw.gamma > 380 ||
      (raw.delta < 0.05 && raw.alpha < 0.05 && raw.beta < 0.05);

    const targetEsi = railHit ? 88.0 : clamp(1.8 + slew * 0.22, 1.5, 45.0);
    this.estimatedEsiMv = this.estimatedEsiMv + 0.25 * (targetEsi - this.estimatedEsiMv);
    return this.estimatedEsiMv;
  }

  private computeNlmsLadder(esiMv: number): { scale: number; mu: number; nlmsState: NlmsState } {
    if (esiMv > 80.0) return { scale: 0, mu: 0.0, nlmsState: 'FROZEN' };
    if (esiMv > 40.0) return { scale: 15, mu: Number((NLMS_MU0 * 15).toFixed(2)), nlmsState: 'MAX_SUPPRESSION' };
    if (esiMv > 10.0) return { scale: 10, mu: Number((NLMS_MU0 * 10).toFixed(2)), nlmsState: 'HIGH_SUPPRESSION' };
    if (esiMv > 8.0) return { scale: 3, mu: Number((NLMS_MU0 * 3).toFixed(2)), nlmsState: 'ADAPTING' };
    if (esiMv > 4.0) return { scale: 2, mu: Number((NLMS_MU0 * 2).toFixed(2)), nlmsState: 'ADAPTING' };
    return { scale: 1, mu: NLMS_MU0, nlmsState: 'NOMINAL' };
  }

  private apply64TapNlms(
    raw: BandValues,
    artifactComponent: BandValues | undefined,
    mu: number,
    frozen: boolean,
    esiMv: number,
  ): BandValues {
    const bands: Array<keyof BandValues> = ['delta', 'alpha', 'beta', 'gamma'];
    const out: BandValues = { ...raw };

    for (const band of bands) {
      const refBuf = this.nlmsRefBuffer[band];
      const weights = this.nlmsWeights[band];
      const win = this.hampelBuffers[band];
      const med = win.length > 3 ? median(win) : raw[band];
      const refVal = artifactComponent
        ? artifactComponent[band]
        : esiMv > 4.5
          ? (raw[band] - med) * clamp((esiMv - 4.0) / 16.0, 0.25, 1.0)
          : 0;

      refBuf.pop();
      refBuf.unshift(refVal);

      let y = 0;
      let normSq = NLMS_EPSILON;
      for (let k = 0; k < NLMS_TAPS; k++) {
        const xk = refBuf[k];
        y += weights[k] * xk;
        normSq += xk * xk;
      }

      const error = raw[band] - y;
      if (!frozen && Math.abs(refVal) > 1e-4) {
        const step = (mu * error) / normSq;
        for (let k = 0; k < NLMS_TAPS; k++) {
          weights[k] = clamp(weights[k] + step * refBuf[k], -2.0, 2.0);
        }
      }

      if (artifactComponent && Math.abs(artifactComponent[band]) > 0.1 && !frozen) {
        const neuralBase = raw[band] - artifactComponent[band];
        const suppressionFactor = clamp(0.62 + mu * 0.52, 0.55, 0.94);
        const nlmsEstimate = neuralBase + artifactComponent[band] * (1 - suppressionFactor);
        out[band] = Math.max(0, 0.2 * Math.max(0, error) + 0.8 * nlmsEstimate);
      } else if (!frozen && esiMv > 8.0) {
        const damp = clamp(mu * 0.45, 0.05, 0.45);
        out[band] = Math.max(0, raw[band] - damp * (raw[band] - med));
      } else {
        out[band] = Math.max(0, raw[band]);
      }
    }

    return out;
  }

  private applyHampelFilter(sample: BandValues): { clean: BandValues; replacedCount: number } {
    const bands: Array<keyof BandValues> = ['delta', 'alpha', 'beta', 'gamma'];
    const clean: BandValues = { ...sample };
    let replacedCount = 0;

    for (const band of bands) {
      const buf = this.hampelBuffers[band];
      buf.push(sample[band]);
      if (buf.length > HAMPEL_WINDOW_SIZE) buf.shift();

      if (buf.length >= 7) {
        const med = median(buf);
        const absDevs = buf.map((v) => Math.abs(v - med));
        const scaledMad = 1.4826 * median(absDevs);
        if (scaledMad > 0.5 && Math.abs(sample[band] - med) > 3.0 * scaledMad) {
          clean[band] = med;
          replacedCount += 1;
        }
      }
    }

    return { clean, replacedCount };
  }

  private handleCalibrationTick(now: number, clean: BandValues): void {
    if (!this.calibrating) return;
    this.calibrationSamples.push({ ...clean });
    const elapsedMs = now - this.calibrationStartAt;
    const durationMs = 5000;
    const progressPct = clamp((elapsedMs / durationMs) * 100, 0, 100);
    const secondsRemaining = Math.max(0, Number(((durationMs - elapsedMs) / 1000).toFixed(1)));

    if (elapsedMs >= durationMs) {
      this.calibrating = false;
      const n = Math.max(1, this.calibrationSamples.length);
      const meanDelta = this.calibrationSamples.reduce((s, x) => s + x.delta, 0) / n;
      const meanAlpha = this.calibrationSamples.reduce((s, x) => s + x.alpha, 0) / n;
      const meanBeta = this.calibrationSamples.reduce((s, x) => s + x.beta, 0) / n;
      const meanGamma = this.calibrationSamples.reduce((s, x) => s + x.gamma, 0) / n;

      const varianceBeta =
        this.calibrationSamples.reduce((s, x) => s + Math.pow(x.beta - meanBeta, 2), 0) / n;
      const stdDevBeta = Math.max(3.5, Math.sqrt(varianceBeta));
      const recommendedBetaThreshold = Number(clamp(meanBeta + 2.5 * stdDevBeta, 55, 220).toFixed(1));

      this.calibration = {
        calibratedAt: now,
        baselineDelta: Number(meanDelta.toFixed(2)),
        baselineAlpha: Number(Math.max(5, meanAlpha).toFixed(2)),
        baselineBeta: Number(meanBeta.toFixed(2)),
        baselineGamma: Number(meanGamma.toFixed(2)),
        stdDevBeta: Number(stdDevBeta.toFixed(2)),
        recommendedBetaThreshold,
      };
      this.config.betaThreshold = recommendedBetaThreshold;

      this.onAuditEvent?.(
        'SUCCESS',
        'CALIBRATION',
        `5s baseline calibration complete (${n} samples): Alpha=${this.calibration.baselineAlpha.toFixed(1)}, Beta=${this.calibration.baselineBeta.toFixed(1)}, Recommended Beta Threshold=${recommendedBetaThreshold}`,
        { calibration: this.calibration },
      );

      this.onCalibrationProgress?.({
        active: false,
        progressPct: 100,
        secondsRemaining: 0,
        result: { ...this.calibration },
      });
    } else if (now - this.lastCalibrationEmitAt >= 180) {
      this.lastCalibrationEmitAt = now;
      this.onCalibrationProgress?.({
        active: true,
        progressPct: Number(progressPct.toFixed(0)),
        secondsRemaining,
      });
    }
  }
}

export class ClientSimulatorEngine {
  private timer: number | null = null;
  private running = false;
  private t = 0;
  private activePreset: SimulatorPreset = 'BASELINE_CALM';
  private presetExpiresAt: number | null = null;
  private baselineAlphaRef = 32.0;
  private currentBands: BandValues = { delta: 18, alpha: 32, beta: 42, gamma: 15 };
  private currentEsiMv = 1.8;
  private onSample: (sample: ClientDspSample) => void;
  private onAuditEvent?: ClientAuditCallback;

  constructor(opts: { onSample: (sample: ClientDspSample) => void; onAuditEvent?: ClientAuditCallback }) {
    this.onSample = opts.onSample;
    this.onAuditEvent = opts.onAuditEvent;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public setBaselineAlpha(alpha: number): void {
    this.baselineAlphaRef = Math.max(10, alpha);
  }

  public injectPreset(preset: SimulatorPreset, durationSec = 10): void {
    this.activePreset = preset;
    this.presetExpiresAt = preset === 'BASELINE_CALM' ? null : Date.now() + durationSec * 1000;
    this.onAuditEvent?.(
      preset === 'ARTIFACT_DISCONNECT' ? 'CRITICAL' : preset.startsWith('ARTIFACT_') ? 'WARN' : 'INFO',
      'SYSTEM',
      `Simulator preset injected: ${preset} (${preset === 'BASELINE_CALM' ? 'continuous' : `${durationSec}s window`}).`,
      { preset, durationSec },
    );
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = window.setInterval(() => this.tick(), 20);
  }

  public stop(): void {
    this.running = false;
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    const now = Date.now();
    this.t += 0.02;

    if (this.presetExpiresAt !== null && now >= this.presetExpiresAt) {
      this.activePreset = 'BASELINE_CALM';
      this.presetExpiresAt = null;
      this.onAuditEvent?.(
        'INFO',
        'SYSTEM',
        'Simulator preset window elapsed — smoothly returning to BASELINE_CALM.',
      );
    }

    const oscSlow = Math.sin(this.t * 1.1) * 2.2 + Math.cos(this.t * 0.43) * 1.6;
    const oscMed = Math.sin(this.t * 2.9) * 2.8 + Math.cos(this.t * 1.7) * 1.9;
    const oscFast = Math.sin(this.t * 5.7) * 2.1 + Math.cos(this.t * 3.8) * 1.4;
    const microNoise = () => (Math.random() - 0.5) * 2.4;

    let targetBands: BandValues;
    let targetEsi = 1.8 + Math.sin(this.t * 0.9) * 0.35;
    let artifact: BandValues = { delta: 0, alpha: 0, beta: 0, gamma: 0 };

    switch (this.activePreset) {
      case 'BASELINE_CALM':
        targetBands = {
          delta: 18 + oscSlow * 0.9,
          alpha: 32 + oscMed * 1.1,
          beta: 42 + oscFast * 1.3,
          gamma: 15 + oscFast * 0.6,
        };
        break;
      case 'EYES_CLOSED_ALPHA':
        targetBands = {
          delta: 20 + oscSlow,
          alpha: this.baselineAlphaRef * 1.78 + Math.sin(this.t * 2.1) * 3.5,
          beta: 30 + oscFast * 0.9,
          gamma: 12 + oscFast * 0.5,
        };
        targetEsi = 2.1 + Math.sin(this.t * 1.1) * 0.4;
        break;
      case 'SMR_MOTOR_IMAGERY':
        targetBands = {
          delta: 16 + oscSlow * 0.8,
          alpha: 22 + oscMed * 0.7,
          beta: 126 + Math.sin(this.t * 3.5) * 11.5,
          gamma: 34 + oscFast * 1.4,
        };
        targetEsi = 2.6 + Math.sin(this.t * 1.3) * 0.4;
        break;
      case 'PRE_FATIGUE_DRIFT':
        targetBands = {
          delta: 84 + Math.sin(this.t * 0.8) * 9.0,
          alpha: 72 + Math.cos(this.t * 1.2) * 7.5,
          beta: 21 + oscFast * 0.7,
          gamma: 10 + oscFast * 0.4,
        };
        targetEsi = 3.1 + Math.sin(this.t * 0.7) * 0.5;
        break;
      case 'ARTIFACT_TAPPING': {
        targetBands = {
          delta: 19 + oscSlow,
          alpha: 33 + oscMed,
          beta: 41 + oscFast,
          gamma: 15 + oscFast * 0.6,
        };
        const tapCycle = Math.sin(this.t * 24.0);
        const impulse = tapCycle > 0.72 ? Math.pow((tapCycle - 0.72) / 0.28, 1.5) : 0;
        const spikeAmp = impulse * (115 + Math.random() * 45);
        artifact = {
          delta: spikeAmp * 0.95,
          alpha: spikeAmp * 0.72,
          beta: spikeAmp * 1.05,
          gamma: spikeAmp * 0.85,
        };
        targetEsi = 27.5 + Math.sin(this.t * 6.0) * 5.8;
        break;
      }
      case 'ARTIFACT_JAW_CLENCH': {
        targetBands = {
          delta: 20 + oscSlow,
          alpha: 31 + oscMed,
          beta: 44 + oscFast,
          gamma: 16 + oscFast * 0.6,
        };
        const emgBurst = 0.7 + 0.3 * Math.sin(this.t * 9.5);
        artifact = {
          delta: 14 * emgBurst + Math.random() * 8,
          alpha: 24 * emgBurst + Math.random() * 10,
          beta: 98 * emgBurst + Math.random() * 26,
          gamma: 118 * emgBurst + Math.random() * 32,
        };
        targetEsi = 15.2 + Math.sin(this.t * 4.2) * 2.6;
        break;
      }
      case 'ARTIFACT_HEAD_NOD': {
        targetBands = {
          delta: 19 + oscSlow,
          alpha: 32 + oscMed,
          beta: 42 + oscFast,
          gamma: 15 + oscFast * 0.6,
        };
        const nodWave = Math.abs(Math.sin(this.t * 2.4));
        artifact = {
          delta: 88 * nodWave + 15,
          alpha: 54 * nodWave + 8,
          beta: 24 * nodWave,
          gamma: 12 * nodWave,
        };
        targetEsi = 11.8 + Math.sin(this.t * 2.4) * 2.9;
        break;
      }
      case 'ARTIFACT_DISCONNECT':
        targetBands = {
          delta: 145 + Math.random() * 45,
          alpha: 110 + Math.random() * 40,
          beta: 160 + Math.random() * 55,
          gamma: 130 + Math.random() * 50,
        };
        targetEsi = 92.4 + Math.sin(this.t * 3.0) * 2.1;
        break;
    }

    const slew = 0.18;
    this.currentBands = {
      delta: Math.max(1, this.currentBands.delta + slew * (targetBands.delta - this.currentBands.delta) + microNoise()),
      alpha: Math.max(1, this.currentBands.alpha + slew * (targetBands.alpha - this.currentBands.alpha) + microNoise()),
      beta: Math.max(1, this.currentBands.beta + slew * (targetBands.beta - this.currentBands.beta) + microNoise()),
      gamma: Math.max(1, this.currentBands.gamma + slew * (targetBands.gamma - this.currentBands.gamma) + microNoise() * 0.7),
    };
    this.currentEsiMv = this.currentEsiMv + 0.25 * (targetEsi - this.currentEsiMv);

    const raw: BandValues = {
      delta: this.currentBands.delta + artifact.delta,
      alpha: this.currentBands.alpha + artifact.alpha,
      beta: this.currentBands.beta + artifact.beta,
      gamma: this.currentBands.gamma + artifact.gamma,
    };
    const hasArtifact =
      artifact.delta > 0.1 || artifact.alpha > 0.1 || artifact.beta > 0.1 || artifact.gamma > 0.1;

    this.onSample({
      timestamp: now,
      source: 'SIMULATOR',
      raw,
      artifactComponent: hasArtifact ? artifact : undefined,
      esiMv: this.currentEsiMv,
      esiMode: 'SIMULATED_1KHZ_DRL',
      activePreset: this.activePreset,
    });
  }
}

// In-browser session recorder fallback for static hosting without backend
class ClientSessionArchive {
  private sessions: Map<string, SessionDetail> = new Map();
  private activeId: string | null = null;
  private activeFrames: TelemetryFrame[] = [];
  private activeEvents: AuditEvent[] = [];
  private activeStartedAt: number | null = null;
  private activeScenarioId: ScenarioId = 'HV_GRID';
  private activeOperatorId = 'OP-01';
  private activeName: string | null = null;

  public getActiveState(): ActiveSessionState {
    return {
      recording: this.activeId !== null,
      sessionId: this.activeId,
      startedAt: this.activeStartedAt,
      sampleCount: this.activeFrames.length,
      name: this.activeName,
    };
  }

  public startSession(scenarioId: ScenarioId, operatorId = 'OP-01'): ActiveSessionState {
    if (this.activeId) this.stopSession();
    const now = Date.now();
    this.activeId = `ses_local_${now}`;
    this.activeStartedAt = now;
    this.activeScenarioId = scenarioId;
    this.activeOperatorId = operatorId;
    this.activeName = `${scenarioId}_${new Date(now).toISOString().slice(11, 19).replace(/:/g, '-')}`;
    this.activeFrames = [];
    this.activeEvents = [];
    return this.getActiveState();
  }

  public appendFrame(frame: TelemetryFrame): void {
    if (!this.activeId) return;
    if (this.activeFrames.length < 18000) {
      this.activeFrames.push(frame);
    }
  }

  public appendEvent(evt: AuditEvent): void {
    if (!this.activeId) return;
    if (this.activeEvents.length < 1000) {
      this.activeEvents.push(evt);
    }
  }

  public stopSession(): SessionSummary | null {
    if (!this.activeId || !this.activeStartedAt) return null;
    const endedAt = Date.now();
    const frames = this.activeFrames;
    const count = Math.max(1, frames.length);
    const avgAmr = Number((frames.reduce((s, f) => s + f.amr, 0) / count).toFixed(2));
    const peakBeta = Number(
      frames.reduce((m, f) => (f.clean.beta > m ? f.clean.beta : m), 0).toFixed(1),
    );
    const avgLatencyMs = Number(
      (frames.reduce((s, f) => s + f.latencyMs, 0) / count).toFixed(1),
    );
    const summary: SessionSummary = {
      id: this.activeId,
      name: this.activeName ?? this.activeId,
      operatorId: this.activeOperatorId,
      scenarioId: this.activeScenarioId,
      startedAt: this.activeStartedAt,
      endedAt,
      durationSec: Number(((endedAt - this.activeStartedAt) / 1000).toFixed(1)),
      sampleCount: frames.length,
      avgAmr,
      peakBeta,
      smrTriggers: frames.filter((f) => f.state === 'SMR_INTENT_TRIGGERED').length,
      fatigueWarnings: frames.filter((f) => f.state === 'PRE_FATIGUE_WARNING').length,
      freezeEvents: frames.filter((f) => f.state === 'ARTIFACT_FREEZE').length,
      avgLatencyMs,
    };

    this.sessions.set(this.activeId, {
      summary,
      telemetry: [...frames],
      events: [...this.activeEvents],
    });

    this.activeId = null;
    this.activeStartedAt = null;
    this.activeName = null;
    this.activeFrames = [];
    this.activeEvents = [];
    return summary;
  }

  public listSummaries(): SessionSummary[] {
    return Array.from(this.sessions.values())
      .map((s) => s.summary)
      .sort((a, b) => b.startedAt - a.startedAt);
  }

  public getDetail(id: string): SessionDetail | null {
    return this.sessions.get(id) ?? null;
  }

  public deleteSession(id: string): boolean {
    return this.sessions.delete(id);
  }

  public buildDownloadUrl(id: string, format: 'csv' | 'json'): string | null {
    const detail = this.sessions.get(id);
    if (!detail) return null;
    let content: string;
    let mime: string;
    if (format === 'json') {
      content = JSON.stringify(detail, null, 2);
      mime = 'application/json';
    } else {
      const headers = [
        'timestamp',
        'seq',
        'source',
        'raw_delta',
        'raw_alpha',
        'raw_beta',
        'raw_gamma',
        'clean_delta',
        'clean_alpha',
        'clean_beta',
        'clean_gamma',
        'esi_mv',
        'nlms_scale',
        'focus_score',
        'fatigue_index',
        'amr',
        'state',
        'latency_ms',
      ];
      const rows = detail.telemetry.map((f) =>
        [
          f.timestamp,
          f.seq,
          f.source,
          f.raw.delta,
          f.raw.alpha,
          f.raw.beta,
          f.raw.gamma,
          f.clean.delta,
          f.clean.alpha,
          f.clean.beta,
          f.clean.gamma,
          f.esiMv,
          f.nlmsScale,
          f.focusScore,
          f.fatigueIndex,
          f.amr,
          f.state,
          f.latencyMs,
        ].join(','),
      );
      content = [headers.join(','), ...rows].join('\n');
      mime = 'text/csv;charset=utf-8';
    }
    return URL.createObjectURL(new Blob([content], { type: mime }));
  }
}

export const clientArchiveStore = new ClientSessionArchive();
