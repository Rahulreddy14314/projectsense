import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ActiveSessionState,
  AuditEvent,
  OperationalState,
  ScenarioId,
  SessionDetail,
  SessionSummary,
  TelemetryFrame,
} from '../types/sense';

interface ActiveRecording {
  summary: SessionSummary;
  events: AuditEvent[];
  ndjsonPath: string;
  eventsPath: string;
  pendingLines: string[];
  amrSum: number;
  latencySum: number;
  prevState: OperationalState;
  flushTimer: NodeJS.Timeout;
  flushing: boolean;
}

export class SessionStore {
  private dataDir: string;
  private sessionsDir: string;
  private indexPath: string;
  private index: SessionSummary[] = [];
  private active: ActiveRecording | null = null;
  private initialized = false;

  constructor(baseDataDir?: string) {
    this.dataDir = baseDataDir ?? path.resolve(__dirname, '../../data');
    this.sessionsDir = path.join(this.dataDir, 'sessions');
    this.indexPath = path.join(this.dataDir, 'sessions.json');
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    await fs.mkdir(this.sessionsDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.indexPath, 'utf-8');
      const parsed = JSON.parse(raw) as SessionSummary[];
      if (Array.isArray(parsed)) {
        this.index = parsed;
      }
    } catch {
      this.index = [];
      await this.saveIndex();
    }
    this.initialized = true;
  }

  public getActiveState(): ActiveSessionState {
    if (!this.active) {
      return {
        recording: false,
        sessionId: null,
        startedAt: null,
        sampleCount: 0,
        name: null,
      };
    }
    return {
      recording: true,
      sessionId: this.active.summary.id,
      startedAt: this.active.summary.startedAt,
      sampleCount: this.active.summary.sampleCount,
      name: this.active.summary.name,
    };
  }

  public async startSession(params: {
    name?: string;
    operatorId?: string;
    scenarioId: ScenarioId;
  }): Promise<ActiveSessionState> {
    await this.init();
    if (this.active) {
      await this.stopSession();
    }

    const now = Date.now();
    const id = `sense_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const ndjsonPath = path.join(this.sessionsDir, `${id}.ndjson`);
    const eventsPath = path.join(this.sessionsDir, `${id}.events.json`);

    await fs.writeFile(ndjsonPath, '', 'utf-8');
    await fs.writeFile(eventsPath, '[]', 'utf-8');

    const summary: SessionSummary = {
      id,
      name: params.name?.trim() || `Session ${new Date(now).toISOString().replace('T', ' ').slice(0, 19)}`,
      operatorId: params.operatorId?.trim() || 'OP-01',
      scenarioId: params.scenarioId,
      startedAt: now,
      endedAt: null,
      durationSec: 0,
      sampleCount: 0,
      avgAmr: 0,
      peakBeta: 0,
      smrTriggers: 0,
      fatigueWarnings: 0,
      freezeEvents: 0,
      avgLatencyMs: 0,
    };

    const flushTimer = setInterval(() => {
      void this.flushPendingLines();
    }, 200);

    this.active = {
      summary,
      events: [],
      ndjsonPath,
      eventsPath,
      pendingLines: [],
      amrSum: 0,
      latencySum: 0,
      prevState: 'NOMINAL',
      flushTimer,
      flushing: false,
    };

    return this.getActiveState();
  }

  public recordTelemetry(frame: TelemetryFrame): void {
    if (!this.active) return;

    const rec = this.active;
    rec.summary.sampleCount += 1;
    rec.amrSum += frame.amr;
    rec.latencySum += frame.latencyMs;

    if (frame.clean.beta > rec.summary.peakBeta) {
      rec.summary.peakBeta = Number(frame.clean.beta.toFixed(2));
    }

    // Count state entry transitions accurately
    if (frame.state !== rec.prevState) {
      if (frame.state === 'SMR_INTENT_TRIGGERED') rec.summary.smrTriggers += 1;
      if (frame.state === 'PRE_FATIGUE_WARNING') rec.summary.fatigueWarnings += 1;
      if (frame.state === 'ARTIFACT_FREEZE') rec.summary.freezeEvents += 1;
    }
    rec.prevState = frame.state;

    rec.pendingLines.push(JSON.stringify(frame));
  }

  public recordEvent(event: AuditEvent): void {
    if (!this.active) return;
    this.active.events.push(event);
  }

  public async stopSession(): Promise<SessionSummary | null> {
    if (!this.active) return null;

    const rec = this.active;
    this.active = null;
    clearInterval(rec.flushTimer);

    // Wait briefly if a flush is currently in flight
    while (rec.flushing) {
      await new Promise((r) => setTimeout(r, 15));
    }

    if (rec.pendingLines.length > 0) {
      const chunk = rec.pendingLines.join('\n') + '\n';
      rec.pendingLines = [];
      await fs.appendFile(rec.ndjsonPath, chunk, 'utf-8');
    }

    const endedAt = Date.now();
    const count = Math.max(1, rec.summary.sampleCount);
    rec.summary.endedAt = endedAt;
    rec.summary.durationSec = Number(((endedAt - rec.summary.startedAt) / 1000).toFixed(2));
    rec.summary.avgAmr = Number((rec.amrSum / count).toFixed(2));
    rec.summary.avgLatencyMs = Number((rec.latencySum / count).toFixed(2));

    await fs.writeFile(rec.eventsPath, JSON.stringify(rec.events, null, 2), 'utf-8');

    this.index.unshift(rec.summary);
    await this.saveIndex();

    return { ...rec.summary };
  }

  public async listSessions(): Promise<SessionSummary[]> {
    await this.init();
    return [...this.index].sort((a, b) => b.startedAt - a.startedAt);
  }

  public async getSessionDetail(id: string): Promise<SessionDetail | null> {
    await this.init();
    const summary = this.index.find((s) => s.id === id);
    if (!summary) return null;

    const ndjsonPath = path.join(this.sessionsDir, `${id}.ndjson`);
    const eventsPath = path.join(this.sessionsDir, `${id}.events.json`);

    const telemetry: TelemetryFrame[] = [];
    try {
      const rawNdjson = await fs.readFile(ndjsonPath, 'utf-8');
      const lines = rawNdjson.split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          telemetry.push(JSON.parse(trimmed) as TelemetryFrame);
        } catch {
          // skip malformed line
        }
      }
    } catch {
      // no telemetry file
    }

    let events: AuditEvent[] = [];
    try {
      const rawEvents = await fs.readFile(eventsPath, 'utf-8');
      events = JSON.parse(rawEvents) as AuditEvent[];
    } catch {
      events = [];
    }

    return {
      summary: { ...summary },
      telemetry,
      events,
    };
  }

  public async deleteSession(id: string): Promise<boolean> {
    await this.init();
    const prevLen = this.index.length;
    this.index = this.index.filter((s) => s.id !== id);
    if (this.index.length === prevLen) return false;

    await this.saveIndex();
    const ndjsonPath = path.join(this.sessionsDir, `${id}.ndjson`);
    const eventsPath = path.join(this.sessionsDir, `${id}.events.json`);
    await fs.rm(ndjsonPath, { force: true });
    await fs.rm(eventsPath, { force: true });
    return true;
  }

  public async exportSessionCsv(id: string): Promise<string | null> {
    const detail = await this.getSessionDetail(id);
    if (!detail) return null;

    const headers = [
      'timestamp',
      'iso_time',
      'seq',
      'source',
      'state',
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
      'nlms_mu',
      'nlms_state',
      'hampel_replaced_pct',
      'focus_score',
      'fatigue_index',
      'amr',
      'latency_ms',
    ];

    const rows = [headers.join(',')];
    for (const f of detail.telemetry) {
      const cols = [
        f.timestamp,
        this.csvEscape(new Date(f.timestamp).toISOString()),
        f.seq,
        this.csvEscape(f.source),
        this.csvEscape(f.state),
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
        f.nlmsMu,
        this.csvEscape(f.nlmsState),
        f.hampelReplacedPct,
        f.focusScore,
        f.fatigueIndex,
        f.amr,
        f.latencyMs,
      ];
      rows.push(cols.join(','));
    }
    return rows.join('\r\n');
  }

  private csvEscape(value: string): string {
    if (/[",\r\n]/.test(value)) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  private async flushPendingLines(): Promise<void> {
    if (!this.active || this.active.flushing || this.active.pendingLines.length === 0) {
      return;
    }
    const rec = this.active;
    rec.flushing = true;
    const batch = rec.pendingLines.splice(0, rec.pendingLines.length);
    try {
      await fs.appendFile(rec.ndjsonPath, batch.join('\n') + '\n', 'utf-8');
    } finally {
      rec.flushing = false;
    }
  }

  private async saveIndex(): Promise<void> {
    await fs.writeFile(this.indexPath, JSON.stringify(this.index, null, 2), 'utf-8');
  }
}
