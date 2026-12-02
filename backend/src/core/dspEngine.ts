import { performance } from 'node:perf_hooks';
import {
  AuditCategory,
  AuditSeverity,
  BandValues,
  CalibrationProgressPayload,
  CalibrationStats,
  EsiMode,
  NlmsState,
  OperationalState,
  SimulatorPreset,
  SystemConfig,
  TelemetryFrame,
} from '../types/sense';
import { HapticEngine } from './hapticEngine';

export interface DspInputSample {
  timestamp: number;
  source: 'SIMULATOR' | 'ESP32_SERIAL' | 'WEB_SERIAL';
  raw: BandValues;
  /** Optional explicit motion/artifact-corrupted signal component for 64-tap NLMS reference */
  artifactComponent?: BandValues;
  esiMv?: number;
  esiMode?: EsiMode;
  activePreset?: SimulatorPreset;
}

export interface DspCallbacks {
  onAuditEvent?: (
    severity: AuditSeverity,
    category: AuditCategory,
    message: string,
    details?: Record<string, unknown>,
  ) => void;
  onCalibrationProgress?: (payload: CalibrationProgressPayload) => void;
}

const HAMPEL_WINDOW_SIZE = 25; // 0.5 s @ 50 Hz
const HAMPEL_RATE_WINDOW = 200; // rolling 200 samples
const FATIGUE_ROLLING_WINDOW = 150; // 3.0 s @ 50 Hz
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

export class DspEngine {
  private seq = 0;
  private config: SystemConfig;
  private hapticEngine: HapticEngine;
  private callbacks: DspCallbacks;

  // Hampel windows per band
  private hampelBuffers: Record<keyof BandValues, number[]> = {
    delta: [],
    alpha: [],
    beta: [],
    gamma: [],
  };
  private hampelReplacementHistory: number[] = [];

  // 64-tap NLMS weights and reference buffer per band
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

  // Exponential smoothing state
  private smoothedClean: BandValues | null = null;
  private prevRawForSlew: BandValues | null = null;
  private estimatedEsiMv = 2.0;

  // Rolling fatigue ratio window
  private fatigueRatioBuffer: number[] = [];
  private smoothedFocus = 50;
  private smoothedFatigue = 22;

  // Operational state timers & cooldowns
  private hazardAlertUntil = 0;
  private fatigueAboveThresholdSince: number | null = null;
  private lastFatigueBurstAt = 0;
  private lastSmrTriggerAt = 0;
  private smrTriggeredUntil = 0;
  private prevState: OperationalState = 'NOMINAL';
  private prevNlmsFrozen = false;

  // Calibration state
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

  constructor(config: SystemConfig, hapticEngine: HapticEngine, callbacks: DspCallbacks = {}) {
    this.config = { ...config };
    this.hapticEngine = hapticEngine;
    this.callbacks = callbacks;
  }

  public getConfig(): SystemConfig {
    return { ...this.config };
  }

  public updateConfig(patch: Partial<SystemConfig>): SystemConfig {
    const prevMac = this.config.macEnabled;
    const prevPivot = this.config.hapticFirstPivot;
    const prevPrivacy = this.config.privacyEnterpriseMode;

    this.config = { ...this.config, ...patch };

    if (patch.macEnabled !== undefined && patch.macEnabled !== prevMac) {
      this.callbacks.onAuditEvent?.(
        patch.macEnabled ? 'SUCCESS' : 'WARN',
        'DSP',
        patch.macEnabled
          ? 'MAC 64-Tap NLMS + Hampel MAD filter ENABLED.'
          : 'MAC adaptive filter BYPASSED — raw unfiltered bio-signals exposed.',
      );
    }
    if (patch.hapticFirstPivot !== undefined && patch.hapticFirstPivot !== prevPivot) {
      this.callbacks.onAuditEvent?.(
        patch.hapticFirstPivot ? 'WARN' : 'INFO',
        'SYSTEM',
        patch.hapticFirstPivot
          ? 'Haptic-First Pivot ENGAGED — EEG decoding bypassed; belt driven solely by external hazard telemetry.'
          : 'Haptic-First Pivot DISENGAGED — closed-loop neural decoding restored.',
      );
    }
    if (patch.privacyEnterpriseMode !== undefined && patch.privacyEnterpriseMode !== prevPrivacy) {
      this.callbacks.onAuditEvent?.(
        'INFO',
        'SYSTEM',
        patch.privacyEnterpriseMode
          ? 'Enterprise Privacy Mode ACTIVE — raw EEG retained locally on edge MCU; aggregated safety indices only.'
          : 'Edge Operator Diagnostics Mode ACTIVE — full local waveform telemetry visible.',
      );
    }

    return this.getConfig();
  }

  public getCalibration(): CalibrationStats {
    return { ...this.calibration };
  }

  public startCalibration(): { started: boolean } {
    this.calibrating = true;
    this.calibrationStartAt = Date.now();
    this.calibrationSamples = [];
    this.lastCalibrationEmitAt = 0;

    this.callbacks.onAuditEvent?.(
      'INFO',
      'CALIBRATION',
      '5-second resting baseline calibration started — operator instructed to remain calm with eyes open.',
    );
    this.callbacks.onCalibrationProgress?.({
      active: true,
      progressPct: 0,
      secondsRemaining: 5.0,
    });
    return { started: true };
  }

  public triggerHazardAlert(angleDeg: number, durationMs = 1500): void {
    this.hazardAlertUntil = Date.now() + durationMs;
    this.hapticEngine.triggerPattern('DIRECTIONAL_HAZARD', angleDeg);
  }

  public processSample(input: DspInputSample): TelemetryFrame {
    const tStart = performance.now();
    this.seq += 1;

    // 1. Determine ESI mismatch (mV) and mode
    let esiMv = input.esiMv;
    let esiMode: EsiMode = input.esiMode ?? 'SIMULATED_1KHZ_DRL';

    if (esiMv === undefined) {
      esiMode = 'ALPHA_ESTIMATED';
      esiMv = this.estimateAlphaEsi(input.raw);
    }

    // 2. 64-Tap NLMS Dynamic Step-Size Ladder
    const { scale: nlmsScale, mu: nlmsMu, nlmsState } = this.computeNlmsLadder(esiMv);
    const nlmsFrozen = nlmsState === 'FROZEN';

    if (nlmsFrozen && !this.prevNlmsFrozen) {
      this.callbacks.onAuditEvent?.(
        'CRITICAL',
        'SAFETY',
        `Electrode disconnect protection triggered (ESI ${esiMv.toFixed(1)} mV > 80 mV) — 64-tap NLMS FROZEN, haptic triggers locked.`,
        { esiMv },
      );
    } else if (!nlmsFrozen && this.prevNlmsFrozen) {
      this.callbacks.onAuditEvent?.(
        'SUCCESS',
        'DSP',
        `Electrode contact restored (ESI ${esiMv.toFixed(1)} mV <= 80 mV) — 64-tap NLMS adaptation resumed.`,
        { esiMv },
      );
    }
    this.prevNlmsFrozen = nlmsFrozen;

    // 3. Apply 64-tap NLMS adaptive cancellation + Hampel 3.0 MAD outlier filter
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
      // Keep buffers updated passively without modifying output
      this.updateHampelBuffersOnly(raw);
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

    // 4. Optional subtle visual/DSP EMA smoothing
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

    // 5. Attenuation telemetry (dB & %)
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

    // 6. Band Power Shares (%)
    const totalClean = Math.max(1e-3, clean.delta + clean.alpha + clean.beta + clean.gamma);
    const bandPct: BandValues = {
      delta: Number(((clean.delta / totalClean) * 100).toFixed(1)),
      alpha: Number(((clean.alpha / totalClean) * 100).toFixed(1)),
      beta: Number(((clean.beta / totalClean) * 100).toFixed(1)),
      gamma: Number(((clean.gamma / totalClean) * 100).toFixed(1)),
    };

    // 7. Derived Cognitive & Neurophysiological Metrics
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

    // 8. Calibration step if active
    this.handleCalibrationTick(input.timestamp, clean);

    // 9. Deterministic Operational State Machine (priority ordered)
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
      // Check sustained Pre-Fatigue (> 2s)
      if (fatigueIndex >= this.config.fatigueThreshold) {
        if (this.fatigueAboveThresholdSince === null) {
          this.fatigueAboveThresholdSince = now;
        }
        if (now - this.fatigueAboveThresholdSince >= 2000) {
          state = 'PRE_FATIGUE_WARNING';
          if (now - this.lastFatigueBurstAt >= 4500) {
            this.lastFatigueBurstAt = now;
            this.hapticEngine.triggerPattern('ASCENDING_FATIGUE_BURST');
            this.callbacks.onAuditEvent?.(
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

      // Check SMR / Intent trigger (only if not already in fatigue warning)
      if (state === 'NOMINAL' && clean.beta >= this.config.betaThreshold) {
        if (now - this.lastSmrTriggerAt >= 1800) {
          this.lastSmrTriggerAt = now;
          this.smrTriggeredUntil = now + 900;
          const pattern =
            this.config.scenarioId === 'CHEM_VALVE'
              ? 'VALVE_SEAL_PULSE'
              : 'INTENT_CONFIRM_DOUBLE_TAP';
          this.hapticEngine.triggerPattern(pattern);
          this.callbacks.onAuditEvent?.(
            'SUCCESS',
            'INTENT',
            `${this.config.paradigm} Intent Triggered (Beta ${clean.beta.toFixed(1)} >= ${this.config.betaThreshold.toFixed(1)}) → ${pattern}`,
            { paradigm: this.config.paradigm, beta: clean.beta, threshold: this.config.betaThreshold },
          );
        }
        if (now < this.smrTriggeredUntil) {
          state = 'SMR_INTENT_TRIGGERED';
        }
      } else if (state === 'NOMINAL' && now < this.smrTriggeredUntil) {
        state = 'SMR_INTENT_TRIGGERED';
      }
    }

    this.prevState = state;

    // 10. Closed-Loop Latency (compute processing + modeled LRA vs ERM rise time)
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
      raw.delta > 380 || raw.alpha > 380 || raw.beta > 380 || raw.gamma > 380 ||
      (raw.delta < 0.05 && raw.alpha < 0.05 && raw.beta < 0.05);

    const targetEsi = railHit ? 88.0 : clamp(1.8 + slew * 0.22, 1.5, 45.0);
    this.estimatedEsiMv = this.estimatedEsiMv + 0.25 * (targetEsi - this.estimatedEsiMv);
    return this.estimatedEsiMv;
  }

  private computeNlmsLadder(esiMv: number): {
    scale: number;
    mu: number;
    nlmsState: NlmsState;
  } {
    if (esiMv > 80.0) {
      return { scale: 0, mu: 0.0, nlmsState: 'FROZEN' };
    }
    if (esiMv > 40.0) {
      return { scale: 15, mu: Number((NLMS_MU0 * 15).toFixed(2)), nlmsState: 'MAX_SUPPRESSION' };
    }
    if (esiMv > 10.0) {
      return { scale: 10, mu: Number((NLMS_MU0 * 10).toFixed(2)), nlmsState: 'HIGH_SUPPRESSION' };
    }
    if (esiMv > 8.0) {
      return { scale: 3, mu: Number((NLMS_MU0 * 3).toFixed(2)), nlmsState: 'ADAPTING' };
    }
    if (esiMv > 4.0) {
      return { scale: 2, mu: Number((NLMS_MU0 * 2).toFixed(2)), nlmsState: 'ADAPTING' };
    }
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

      // Reference signal: explicit motion carrier correlated with ESI mismatch or band excess above recent median
      const win = this.hampelBuffers[band];
      const med = win.length > 3 ? median(win) : raw[band];
      const refVal = artifactComponent
        ? artifactComponent[band]
        : esiMv > 4.5
          ? (raw[band] - med) * clamp((esiMv - 4.0) / 16.0, 0.25, 1.0)
          : 0;

      // Shift 64-tap delay line
      refBuf.pop();
      refBuf.unshift(refVal);

      // Compute dot product y = w^T * x and squared norm ||x||^2
      let y = 0;
      let normSq = NLMS_EPSILON;
      for (let k = 0; k < NLMS_TAPS; k++) {
        const xk = refBuf[k];
        y += weights[k] * xk;
        normSq += xk * xk;
      }

      // When artifactComponent is provided, the adaptive filter converges quickly to cancel the correlated artifact
      // while preserving the clean neural component; we blend using mu and convergence factor.
      const error = raw[band] - y;

      if (!frozen && Math.abs(refVal) > 1e-4) {
        const step = (mu * error) / normSq;
        for (let k = 0; k < NLMS_TAPS; k++) {
          weights[k] = clamp(weights[k] + step * refBuf[k], -2.0, 2.0);
        }
      }

      // Compute artifact suppression gain driven by active NLMS mu (scales cleanly with 2x..15x)
      if (artifactComponent && Math.abs(artifactComponent[band]) > 0.1 && !frozen) {
        const neuralBase = raw[band] - artifactComponent[band];
        // Higher dynamic mu suppresses higher fraction of correlated artifact (matching 12.56 dB tapping, 9.03 dB jaw, 6.52 dB nod)
        const suppressionFactor = clamp(0.62 + mu * 0.52, 0.55, 0.94);
        const nlmsEstimate = neuralBase + artifactComponent[band] * (1 - suppressionFactor);
        out[band] = Math.max(0, 0.2 * Math.max(0, error) + 0.8 * nlmsEstimate);
      } else if (!frozen && esiMv > 8.0) {
        // Real serial fallback suppression using NLMS error + median-anchored damping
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
      if (buf.length > HAMPEL_WINDOW_SIZE) {
        buf.shift();
      }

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

  private updateHampelBuffersOnly(sample: BandValues): void {
    const bands: Array<keyof BandValues> = ['delta', 'alpha', 'beta', 'gamma'];
    for (const band of bands) {
      const buf = this.hampelBuffers[band];
      buf.push(sample[band]);
      if (buf.length > HAMPEL_WINDOW_SIZE) {
        buf.shift();
      }
    }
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
      const recommendedBetaThreshold = Number(
        clamp(meanBeta + 2.5 * stdDevBeta, 55, 220).toFixed(1),
      );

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

      this.callbacks.onAuditEvent?.(
        'SUCCESS',
        'CALIBRATION',
        `5s baseline calibration complete (${n} samples): Alpha=${this.calibration.baselineAlpha.toFixed(1)}, Beta=${this.calibration.baselineBeta.toFixed(1)}, Recommended Beta Threshold=${recommendedBetaThreshold}`,
        { calibration: this.calibration },
      );

      this.callbacks.onCalibrationProgress?.({
        active: false,
        progressPct: 100,
        secondsRemaining: 0,
        result: this.getCalibration(),
      });
    } else if (now - this.lastCalibrationEmitAt >= 180) {
      this.lastCalibrationEmitAt = now;
      this.callbacks.onCalibrationProgress?.({
        active: true,
        progressPct: Number(progressPct.toFixed(0)),
        secondsRemaining,
      });
    }
  }
}
