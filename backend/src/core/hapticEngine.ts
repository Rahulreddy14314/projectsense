import { AuditCategory, AuditSeverity, HapticNodeState, HapticPattern } from '../types/sense';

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

export interface HapticCallbacks {
  onSerialCommand?: (cmd: string) => void;
  onAuditEvent?: (
    severity: AuditSeverity,
    category: AuditCategory,
    message: string,
    details?: Record<string, unknown>,
  ) => void;
}

export class HapticEngine {
  private nodes: HapticNodeState[];
  private nodeTimers: Map<number, NodeJS.Timeout> = new Map();
  private sequenceTimers: Set<NodeJS.Timeout> = new Set();
  private d2Timer: NodeJS.Timeout | null = null;
  private d25Timer: NodeJS.Timeout | null = null;
  private esp32D2 = false;
  private esp32D25 = false;
  private estopActive = false;
  private callbacks: HapticCallbacks;

  constructor(callbacks: HapticCallbacks = {}) {
    this.callbacks = callbacks;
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
      this.callbacks.onSerialCommand?.('PATTERN:STOP');
      this.callbacks.onSerialCommand?.('HAPTIC:0');
      this.callbacks.onAuditEvent?.(
        'CRITICAL',
        'SAFETY',
        'EMERGENCY STOP engaged — all 8 LRA belt nodes and ESP32 D25 output halted.',
        { estopActive: true },
      );
    } else {
      this.callbacks.onAuditEvent?.(
        'INFO',
        'SAFETY',
        'EMERGENCY STOP released — haptic actuation bus re-armed.',
        { estopActive: false },
      );
    }
  }

  public haltAll(): void {
    for (const timer of this.nodeTimers.values()) {
      clearTimeout(timer);
    }
    this.nodeTimers.clear();

    for (const timer of this.sequenceTimers) {
      clearTimeout(timer);
    }
    this.sequenceTimers.clear();

    if (this.d2Timer) {
      clearTimeout(this.d2Timer);
      this.d2Timer = null;
    }
    if (this.d25Timer) {
      clearTimeout(this.d25Timer);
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
    if (this.estopActive) {
      return false;
    }
    const normalizedZone = ((Math.round(zone) % 8) + 8) % 8;
    const clampedIntensity = Math.max(0, Math.min(100, Math.round(intensity)));
    const clampedDuration = Math.max(20, Math.min(2000, Math.round(durationMs)));

    const node = this.nodes[normalizedZone];
    node.active = clampedIntensity > 0;
    node.intensity = clampedIntensity;
    node.freqHz = freqHz;
    node.lastTriggeredAt = Date.now();

    const existing = this.nodeTimers.get(normalizedZone);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      node.active = false;
      node.intensity = 0;
      this.nodeTimers.delete(normalizedZone);
    }, clampedDuration);
    this.nodeTimers.set(normalizedZone, timer);

    this.pulseAlphaPins(clampedDuration);
    this.callbacks.onSerialCommand?.(`ZONE:${normalizedZone}:${clampedIntensity}`);
    this.callbacks.onSerialCommand?.('HAPTIC:1');

    if (!suppressAudit) {
      this.callbacks.onAuditEvent?.(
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
      this.callbacks.onAuditEvent?.(
        'WARN',
        'SAFETY',
        `Blocked haptic pattern ${pattern} — EMERGENCY STOP active.`,
      );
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

        this.callbacks.onSerialCommand?.('PATTERN:HAZARD');
        this.callbacks.onAuditEvent?.(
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
            const intensity = Math.min(100, 48 + sweep * 22 + i * 4);
            this.scheduleStep(delay, () => {
              this.triggerNode(i, intensity, 110, 175, true);
            });
          }
        }
        this.callbacks.onSerialCommand?.('PATTERN:FATIGUE');
        this.callbacks.onAuditEvent?.(
          'WARN',
          'HAPTIC',
          'ASCENDING_FATIGUE_BURST fired (2× 360° wakefulness sweep N0→N7).',
          { pattern },
        );
        return true;
      }

      case 'INTENT_CONFIRM_DOUBLE_TAP': {
        this.triggerNode(0, 88, 80, 175, true);
        this.triggerNode(4, 88, 80, 175, true);
        this.scheduleStep(170, () => {
          this.triggerNode(0, 92, 80, 175, true);
          this.triggerNode(4, 92, 80, 175, true);
        });
        this.callbacks.onSerialCommand?.('PATTERN:CONFIRM');
        this.callbacks.onAuditEvent?.(
          'SUCCESS',
          'HAPTIC',
          'INTENT_CONFIRM_DOUBLE_TAP fired on N0 (Front) + N4 (Back) [80 ms × 2].',
          { pattern },
        );
        return true;
      }

      case 'VALVE_SEAL_PULSE': {
        this.triggerNode(2, 82, 260, 175, true);
        this.triggerNode(6, 82, 260, 175, true);
        this.callbacks.onSerialCommand?.('PATTERN:CONFIRM');
        this.callbacks.onAuditEvent?.(
          'SUCCESS',
          'HAPTIC',
          'VALVE_SEAL_PULSE bilateral confirmation fired on N2 (Right) + N6 (Left).',
          { pattern },
        );
        return true;
      }
    }
  }

  private scheduleStep(delayMs: number, fn: () => void): void {
    const timer = setTimeout(() => {
      this.sequenceTimers.delete(timer);
      if (!this.estopActive) {
        fn();
      }
    }, delayMs);
    this.sequenceTimers.add(timer);
  }

  private pulseAlphaPins(durationMs: number): void {
    this.esp32D2 = true;
    this.esp32D25 = true;

    if (this.d2Timer) clearTimeout(this.d2Timer);
    if (this.d25Timer) clearTimeout(this.d25Timer);

    this.d2Timer = setTimeout(() => {
      this.esp32D2 = false;
      this.d2Timer = null;
      this.callbacks.onSerialCommand?.('HAPTIC:0');
    }, durationMs);

    this.d25Timer = setTimeout(() => {
      this.esp32D25 = false;
      this.d25Timer = null;
    }, durationMs);
  }

  public dispose(): void {
    this.haltAll();
  }
}
