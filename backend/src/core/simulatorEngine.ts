import { AuditCategory, AuditSeverity, BandValues, SimulatorPreset } from '../types/sense';
import { DspInputSample } from './dspEngine';

export interface SimulatorCallbacks {
  onSample: (sample: DspInputSample) => void;
  onAuditEvent?: (
    severity: AuditSeverity,
    category: AuditCategory,
    message: string,
    details?: Record<string, unknown>,
  ) => void;
}

export class SimulatorEngine {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private t = 0;
  private activePreset: SimulatorPreset = 'BASELINE_CALM';
  private presetExpiresAt: number | null = null;
  private baselineAlphaRef = 32.0;
  private callbacks: SimulatorCallbacks;

  // Smoothly interpolated current state envelopes
  private currentBands: BandValues = { delta: 18, alpha: 32, beta: 42, gamma: 15 };
  private currentEsiMv = 1.8;

  constructor(callbacks: SimulatorCallbacks) {
    this.callbacks = callbacks;
  }

  public setBaselineAlpha(alpha: number): void {
    this.baselineAlphaRef = Math.max(10, alpha);
  }

  public getActivePreset(): SimulatorPreset {
    return this.activePreset;
  }

  public injectPreset(preset: SimulatorPreset, durationSec = 10): void {
    this.activePreset = preset;
    this.presetExpiresAt = preset === 'BASELINE_CALM' ? null : Date.now() + durationSec * 1000;

    this.callbacks.onAuditEvent?.(
      preset === 'ARTIFACT_DISCONNECT' ? 'CRITICAL' : preset.startsWith('ARTIFACT_') ? 'WARN' : 'INFO',
      'SYSTEM',
      `Simulator preset injected: ${preset} (${preset === 'BASELINE_CALM' ? 'continuous' : `${durationSec}s window`}).`,
      { preset, durationSec },
    );
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => this.tick(), 20); // 50 Hz
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick(): void {
    const now = Date.now();
    this.t += 0.02;

    if (this.presetExpiresAt !== null && now >= this.presetExpiresAt) {
      this.activePreset = 'BASELINE_CALM';
      this.presetExpiresAt = null;
      this.callbacks.onAuditEvent?.(
        'INFO',
        'SYSTEM',
        'Simulator preset window elapsed — smoothly returning to BASELINE_CALM.',
      );
    }

    // Organic multi-harmonic neural carrier
    const oscSlow = Math.sin(this.t * 1.1) * 2.2 + Math.cos(this.t * 0.43) * 1.6;
    const oscMed = Math.sin(this.t * 2.9) * 2.8 + Math.cos(this.t * 1.7) * 1.9;
    const oscFast = Math.sin(this.t * 5.7) * 2.1 + Math.cos(this.t * 3.8) * 1.4;
    const microNoise = () => (Math.random() - 0.5) * 2.4;

    let targetBands: BandValues;
    let targetEsi = 1.8 + Math.sin(this.t * 0.9) * 0.35;
    let artifact: BandValues = { delta: 0, alpha: 0, beta: 0, gamma: 0 };

    switch (this.activePreset) {
      case 'BASELINE_CALM': {
        targetBands = {
          delta: 18 + oscSlow * 0.9,
          alpha: 32 + oscMed * 1.1,
          beta: 42 + oscFast * 1.3,
          gamma: 15 + oscFast * 0.6,
        };
        break;
      }

      case 'EYES_CLOSED_ALPHA': {
        const amrTarget = this.baselineAlphaRef * 1.78;
        targetBands = {
          delta: 20 + oscSlow,
          alpha: amrTarget + Math.sin(this.t * 2.1) * 3.5,
          beta: 30 + oscFast * 0.9,
          gamma: 12 + oscFast * 0.5,
        };
        targetEsi = 2.1 + Math.sin(this.t * 1.1) * 0.4;
        break;
      }

      case 'SMR_MOTOR_IMAGERY': {
        // Upper-alpha ERD dip + sharp Beta motor imagery surge
        targetBands = {
          delta: 16 + oscSlow * 0.8,
          alpha: 22 + oscMed * 0.7,
          beta: 126 + Math.sin(this.t * 3.5) * 11.5,
          gamma: 34 + oscFast * 1.4,
        };
        targetEsi = 2.6 + Math.sin(this.t * 1.3) * 0.4;
        break;
      }

      case 'PRE_FATIGUE_DRIFT': {
        targetBands = {
          delta: 84 + Math.sin(this.t * 0.8) * 9.0,
          alpha: 72 + Math.cos(this.t * 1.2) * 7.5,
          beta: 21 + oscFast * 0.7,
          gamma: 10 + oscFast * 0.4,
        };
        targetEsi = 3.1 + Math.sin(this.t * 0.7) * 0.5;
        break;
      }

      case 'ARTIFACT_TAPPING': {
        targetBands = {
          delta: 19 + oscSlow,
          alpha: 33 + oscMed,
          beta: 41 + oscFast,
          gamma: 15 + oscFast * 0.6,
        };
        // Periodic 2-7 Hz contact impulses + ESI 22..35 mV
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
        // Broadband high-frequency EMG surge in Beta/Gamma + ESI 12..18 mV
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
        // Low-frequency mechanical motion drift + ESI 9..15 mV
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

      case 'ARTIFACT_DISCONNECT': {
        targetBands = {
          delta: 145 + Math.random() * 45,
          alpha: 110 + Math.random() * 40,
          beta: 160 + Math.random() * 55,
          gamma: 130 + Math.random() * 50,
        };
        targetEsi = 92.4 + Math.sin(this.t * 3.0) * 2.1;
        break;
      }
    }

    // Smoothly slew baseline neural envelope (0.18 alpha)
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

    this.callbacks.onSample({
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
