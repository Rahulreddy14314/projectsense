import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { DspEngine, DspInputSample } from './core/dspEngine';
import { HapticEngine } from './core/hapticEngine';
import { SerialManager } from './core/serialManager';
import { SimulatorEngine } from './core/simulatorEngine';
import { createApiRouter } from './routes/api';
import { SessionStore } from './storage/sessionStore';
import {
  AuditCategory,
  AuditEvent,
  AuditSeverity,
  SystemConfig,
  WsEnvelope,
} from './types/sense';

const PORT = Number(process.env.PORT ?? 8080);
const startedAt = Date.now();

const defaultConfig: SystemConfig = {
  betaThreshold: 80.0,
  fatigueThreshold: 72.0,
  macEnabled: true,
  smoothingFactor: 0.25,
  paradigm: 'SMR',
  scenarioId: 'HV_GRID',
  hapticFirstPivot: false,
  privacyEnterpriseMode: false,
  lraMode: true,
};

async function bootstrap(): Promise<void> {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const sessionStore = new SessionStore();
  await sessionStore.init();

  const recentAuditLogs: AuditEvent[] = [];

  const broadcast = (envelope: WsEnvelope): void => {
    const raw = JSON.stringify(envelope);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  };

  const emitAuditEvent = (
    severity: AuditSeverity,
    category: AuditCategory,
    message: string,
    details?: Record<string, unknown>,
  ): void => {
    const event: AuditEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      severity,
      category,
      message,
      details,
    };
    recentAuditLogs.unshift(event);
    if (recentAuditLogs.length > 200) {
      recentAuditLogs.pop();
    }
    sessionStore.recordEvent(event);
    broadcast({ type: 'audit_event', timestamp: event.timestamp, payload: event });
  };

  let serialManager: SerialManager;

  const hapticEngine = new HapticEngine({
    onSerialCommand: (cmd) => {
      serialManager?.sendCommand(cmd);
    },
    onAuditEvent: emitAuditEvent,
  });

  const dspEngine = new DspEngine(defaultConfig, hapticEngine, {
    onAuditEvent: emitAuditEvent,
    onCalibrationProgress: (payload) => {
      if (payload.result) {
        simulatorEngine.setBaselineAlpha(payload.result.baselineAlpha);
        broadcast({
          type: 'config_updated',
          timestamp: Date.now(),
          payload: dspEngine.getConfig(),
        });
      }
      broadcast({ type: 'calibration_progress', timestamp: Date.now(), payload });
    },
  });

  let sampleTickCounter = 0;

  const handleIncomingSample = (sample: DspInputSample): void => {
    const frame = dspEngine.processSample(sample);
    sessionStore.recordTelemetry(frame);

    sampleTickCounter += 1;
    if (sessionStore.getActiveState().recording && sampleTickCounter % 25 === 0) {
      broadcast({
        type: 'session_status',
        timestamp: Date.now(),
        payload: sessionStore.getActiveState(),
      });
    }

    broadcast({
      type: 'telemetry',
      timestamp: frame.timestamp,
      payload: frame,
    });
  };

  const simulatorEngine = new SimulatorEngine({
    onSample: (sample) => {
      if (serialManager.getStatus().mode === 'SIMULATOR') {
        handleIncomingSample(sample);
      }
    },
    onAuditEvent: emitAuditEvent,
  });

  serialManager = new SerialManager({
    onSample: (sample) => {
      if (serialManager.getStatus().mode === 'LIVE_SERIAL') {
        handleIncomingSample(sample);
      }
    },
    onStatusChange: (status) => {
      broadcast({
        type: 'connection_status',
        timestamp: Date.now(),
        payload: status,
      });
    },
    onAuditEvent: emitAuditEvent,
  });

  const switchMode = (mode: 'SIMULATOR' | 'LIVE_SERIAL'): void => {
    const prev = serialManager.getStatus().mode;
    serialManager.setMode(mode);
    if (mode === 'SIMULATOR') {
      simulatorEngine.start();
    } else {
      simulatorEngine.stop();
    }
    if (prev !== mode) {
      emitAuditEvent('INFO', 'SYSTEM', `Switched telemetry source to ${mode}.`);
    }
  };

  wss.on('connection', (ws) => {
    const snapshot: WsEnvelope = {
      type: 'init_snapshot',
      timestamp: Date.now(),
      payload: {
        config: dspEngine.getConfig(),
        connectionStatus: serialManager.getStatus(),
        calibration: dspEngine.getCalibration(),
        activeSession: sessionStore.getActiveState(),
        estopActive: hapticEngine.isEstopActive(),
        activePreset: simulatorEngine.getActivePreset(),
        recentAuditLogs: recentAuditLogs.slice(0, 60),
        hapticNodes: hapticEngine.getNodes(),
      },
    };
    ws.send(JSON.stringify(snapshot));
  });

  app.use(
    '/api',
    createApiRouter({
      startedAt,
      dspEngine,
      hapticEngine,
      simulatorEngine,
      serialManager,
      sessionStore,
      getClientCount: () => wss.clients.size,
      broadcastConfig: (config) => {
        broadcast({ type: 'config_updated', timestamp: Date.now(), payload: config });
      },
      broadcastSessionStatus: () => {
        broadcast({
          type: 'session_status',
          timestamp: Date.now(),
          payload: sessionStore.getActiveState(),
        });
      },
      broadcastEstopStatus: (active) => {
        broadcast({ type: 'estop_status', timestamp: Date.now(), payload: { active } });
      },
      switchMode,
    }),
  );

  // Start simulator by default
  simulatorEngine.start();
  emitAuditEvent(
    'INFO',
    'SYSTEM',
    'Project SENSE Core Engine initialized in 50 Hz Lab Simulator mode.',
  );

  server.listen(PORT, () => {
    console.log(`[PROJECT SENSE] Backend API + WS listening on http://localhost:${PORT}`);
  });

  const shutdown = async (): Promise<void> => {
    simulatorEngine.stop();
    hapticEngine.dispose();
    await serialManager.dispose();
    if (sessionStore.getActiveState().recording) {
      await sessionStore.stopSession();
    }
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[PROJECT SENSE] Fatal startup error:', err);
  process.exit(1);
});
