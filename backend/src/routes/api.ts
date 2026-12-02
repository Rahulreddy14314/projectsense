import express, { Request, Response } from 'express';
import { z } from 'zod';
import { DspEngine } from '../core/dspEngine';
import { HapticEngine } from '../core/hapticEngine';
import { SerialManager } from '../core/serialManager';
import { SimulatorEngine } from '../core/simulatorEngine';
import { SessionStore } from '../storage/sessionStore';
import { HapticPattern, ScenarioId, SimulatorPreset, SystemConfig } from '../types/sense';

export interface ApiDependencies {
  startedAt: number;
  dspEngine: DspEngine;
  hapticEngine: HapticEngine;
  simulatorEngine: SimulatorEngine;
  serialManager: SerialManager;
  sessionStore: SessionStore;
  getClientCount: () => number;
  broadcastConfig: (config: SystemConfig) => void;
  broadcastSessionStatus: () => void;
  broadcastEstopStatus: (active: boolean) => void;
  switchMode: (mode: 'SIMULATOR' | 'LIVE_SERIAL') => void;
}

const connectSchema = z.object({
  path: z.string().min(1),
  baudRate: z.number().int().min(1200).max(2000000).optional(),
});

const modeSchema = z.object({
  mode: z.enum(['SIMULATOR', 'LIVE_SERIAL']),
});

const configPatchSchema = z.object({
  betaThreshold: z.number().min(10).max(300).optional(),
  fatigueThreshold: z.number().min(20).max(99).optional(),
  macEnabled: z.boolean().optional(),
  smoothingFactor: z.number().min(0).max(0.95).optional(),
  paradigm: z.enum(['SMR', 'P300', 'SSSEP']).optional(),
  scenarioId: z
    .enum(['HV_GRID', 'MINING_EXCAVATOR', 'AUTO_QA', 'CHEM_VALVE', 'WAREHOUSE_AMR'])
    .optional(),
  hapticFirstPivot: z.boolean().optional(),
  privacyEnterpriseMode: z.boolean().optional(),
  lraMode: z.boolean().optional(),
});

const injectSchema = z.object({
  preset: z.enum([
    'BASELINE_CALM',
    'EYES_CLOSED_ALPHA',
    'SMR_MOTOR_IMAGERY',
    'PRE_FATIGUE_DRIFT',
    'ARTIFACT_TAPPING',
    'ARTIFACT_JAW_CLENCH',
    'ARTIFACT_HEAD_NOD',
    'ARTIFACT_DISCONNECT',
  ]),
  durationSec: z.number().min(1).max(300).optional(),
});

const hapticTriggerSchema = z.object({
  zone: z.number().int().min(0).max(7),
  intensity: z.number().min(0).max(100).optional(),
  durationMs: z.number().min(20).max(2000).optional(),
});

const hapticPatternSchema = z.object({
  pattern: z.enum([
    'DIRECTIONAL_HAZARD',
    'ASCENDING_FATIGUE_BURST',
    'INTENT_CONFIRM_DOUBLE_TAP',
    'VALVE_SEAL_PULSE',
  ]),
  angleDeg: z.number().min(0).max(360).optional(),
});

const estopSchema = z.object({
  active: z.boolean(),
});

const sessionStartSchema = z.object({
  name: z.string().max(120).optional(),
  operatorId: z.string().max(40).optional(),
  scenarioId: z.enum(['HV_GRID', 'MINING_EXCAVATOR', 'AUTO_QA', 'CHEM_VALVE', 'WAREHOUSE_AMR']),
});

export function createApiRouter(deps: ApiDependencies): express.Router {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    const conn = deps.serialManager.getStatus();
    res.json({
      status: 'ok',
      version: '1.0.0',
      uptimeSec: Number(((Date.now() - deps.startedAt) / 1000).toFixed(1)),
      mode: conn.mode,
      connectedPort: conn.portPath,
      serialConnected: conn.serialConnected,
      activeClients: deps.getClientCount(),
    });
  });

  router.get('/ports', async (_req: Request, res: Response) => {
    const ports = await deps.serialManager.listPorts();
    res.json({
      serialAvailable: deps.serialManager.getStatus().serialAvailable,
      ports,
    });
  });

  router.post('/hardware/connect', async (req: Request, res: Response) => {
    const parsed = connectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request body', details: parsed.error.flatten() });
      return;
    }
    try {
      const status = await deps.serialManager.connect(
        parsed.data.path,
        parsed.data.baudRate ?? 115200,
      );
      deps.switchMode('LIVE_SERIAL');
      res.json({ ok: true, status });
    } catch (err) {
      res.status(409).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to connect serial port',
      });
    }
  });

  router.post('/hardware/disconnect', async (_req: Request, res: Response) => {
    const status = await deps.serialManager.disconnect();
    deps.switchMode('SIMULATOR');
    res.json({ ok: true, status });
  });

  router.post('/mode', (req: Request, res: Response) => {
    const parsed = modeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid mode', details: parsed.error.flatten() });
      return;
    }
    deps.switchMode(parsed.data.mode);
    res.json({ ok: true, status: deps.serialManager.getStatus() });
  });

  router.get('/config', (_req: Request, res: Response) => {
    res.json(deps.dspEngine.getConfig());
  });

  router.patch('/config', (req: Request, res: Response) => {
    const parsed = configPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid config patch', details: parsed.error.flatten() });
      return;
    }
    const updated = deps.dspEngine.updateConfig(parsed.data);
    if (parsed.data.betaThreshold !== undefined) {
      deps.serialManager.sendCommand(`THRESH:${parsed.data.betaThreshold}`);
    }
    deps.broadcastConfig(updated);
    res.json(updated);
  });

  router.post('/calibrate/start', (_req: Request, res: Response) => {
    const result = deps.dspEngine.startCalibration();
    res.json({ ok: true, ...result });
  });

  router.post('/simulator/inject', (req: Request, res: Response) => {
    const parsed = injectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid simulator preset', details: parsed.error.flatten() });
      return;
    }
    deps.simulatorEngine.injectPreset(
      parsed.data.preset as SimulatorPreset,
      parsed.data.durationSec ?? 10,
    );
    res.json({ ok: true, activePreset: deps.simulatorEngine.getActivePreset() });
  });

  router.post('/haptic/trigger', (req: Request, res: Response) => {
    const parsed = hapticTriggerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid haptic trigger', details: parsed.error.flatten() });
      return;
    }
    const triggered = deps.hapticEngine.triggerNode(
      parsed.data.zone,
      parsed.data.intensity ?? 85,
      parsed.data.durationMs ?? 240,
    );
    res.json({ ok: triggered, estopActive: deps.hapticEngine.isEstopActive() });
  });

  router.post('/haptic/pattern', (req: Request, res: Response) => {
    const parsed = hapticPatternSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid haptic pattern', details: parsed.error.flatten() });
      return;
    }
    const pattern = parsed.data.pattern as HapticPattern;
    const angle = parsed.data.angleDeg ?? 0;
    let triggered = false;
    if (pattern === 'DIRECTIONAL_HAZARD') {
      if (!deps.hapticEngine.isEstopActive()) {
        deps.dspEngine.triggerHazardAlert(angle, 1600);
        triggered = true;
      }
    } else {
      triggered = deps.hapticEngine.triggerPattern(pattern, angle);
    }
    res.json({ ok: triggered, estopActive: deps.hapticEngine.isEstopActive() });
  });

  router.post('/haptic/estop', (req: Request, res: Response) => {
    const parsed = estopSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid estop payload', details: parsed.error.flatten() });
      return;
    }
    deps.hapticEngine.setEstop(parsed.data.active);
    deps.broadcastEstopStatus(parsed.data.active);
    res.json({ ok: true, active: parsed.data.active });
  });

  router.post('/sessions/start', async (req: Request, res: Response) => {
    const parsed = sessionStartSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid session start payload', details: parsed.error.flatten() });
      return;
    }
    const state = await deps.sessionStore.startSession({
      name: parsed.data.name,
      operatorId: parsed.data.operatorId,
      scenarioId: parsed.data.scenarioId as ScenarioId,
    });
    deps.broadcastSessionStatus();
    res.json({ ok: true, session: state });
  });

  router.post('/sessions/stop', async (_req: Request, res: Response) => {
    const summary = await deps.sessionStore.stopSession();
    deps.broadcastSessionStatus();
    res.json({ ok: true, summary });
  });

  router.get('/sessions', async (_req: Request, res: Response) => {
    const sessions = await deps.sessionStore.listSessions();
    res.json({ sessions });
  });

  router.get('/sessions/:id', async (req: Request, res: Response) => {
    const detail = await deps.sessionStore.getSessionDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json(detail);
  });

  router.delete('/sessions/:id', async (req: Request, res: Response) => {
    const deleted = await deps.sessionStore.deleteSession(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/sessions/:id/export', async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const format = String(req.query.format ?? 'json').toLowerCase();

    if (format === 'csv') {
      const csv = await deps.sessionStore.exportSessionCsv(id);
      if (!csv) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${id}.csv"`);
      res.send(csv);
      return;
    }

    const detail = await deps.sessionStore.getSessionDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${id}.json"`);
    res.send(JSON.stringify(detail, null, 2));
  });

  return router;
}
