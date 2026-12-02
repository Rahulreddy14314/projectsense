import {
  ActiveSessionState,
  ConnectionStatus,
  HapticPattern,
  ScenarioId,
  SerialPortInfo,
  SessionDetail,
  SessionSummary,
  SimulatorPreset,
  SystemConfig,
} from '../types/sense';

const BASE_API = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_API}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const apiClient = {
  getHealth: () =>
    request<{
      status: string;
      version: string;
      uptimeSec: number;
      mode: string;
      connectedPort: string | null;
      serialConnected: boolean;
      activeClients: number;
    }>('/health'),

  getPorts: () =>
    request<{ serialAvailable: boolean; ports: SerialPortInfo[] }>('/ports'),

  connectHardware: (path: string, baudRate = 115200) =>
    request<{ ok: boolean; status: ConnectionStatus }>('/hardware/connect', {
      method: 'POST',
      body: JSON.stringify({ path, baudRate }),
    }),

  disconnectHardware: () =>
    request<{ ok: boolean; status: ConnectionStatus }>('/hardware/disconnect', {
      method: 'POST',
    }),

  setMode: (mode: 'SIMULATOR' | 'LIVE_SERIAL') =>
    request<{ ok: boolean; status: ConnectionStatus }>('/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  getConfig: () => request<SystemConfig>('/config'),

  updateConfig: (patch: Partial<SystemConfig>) =>
    request<SystemConfig>('/config', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  startCalibration: () =>
    request<{ ok: boolean; started: boolean }>('/calibrate/start', {
      method: 'POST',
    }),

  injectSimulator: (preset: SimulatorPreset, durationSec = 10) =>
    request<{ ok: boolean; activePreset: SimulatorPreset }>('/simulator/inject', {
      method: 'POST',
      body: JSON.stringify({ preset, durationSec }),
    }),

  triggerHapticNode: (zone: number, intensity = 85, durationMs = 240) =>
    request<{ ok: boolean; estopActive: boolean }>('/haptic/trigger', {
      method: 'POST',
      body: JSON.stringify({ zone, intensity, durationMs }),
    }),

  triggerHapticPattern: (pattern: HapticPattern, angleDeg = 0) =>
    request<{ ok: boolean; estopActive: boolean }>('/haptic/pattern', {
      method: 'POST',
      body: JSON.stringify({ pattern, angleDeg }),
    }),

  setEstop: (active: boolean) =>
    request<{ ok: boolean; active: boolean }>('/haptic/estop', {
      method: 'POST',
      body: JSON.stringify({ active }),
    }),

  startSession: (payload: { name?: string; operatorId?: string; scenarioId: ScenarioId }) =>
    request<{ ok: boolean; session: ActiveSessionState }>('/sessions/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  stopSession: () =>
    request<{ ok: boolean; summary: SessionSummary | null }>('/sessions/stop', {
      method: 'POST',
    }),

  listSessions: () => request<{ sessions: SessionSummary[] }>('/sessions'),

  getSessionDetail: (id: string) => request<SessionDetail>(`/sessions/${encodeURIComponent(id)}`),

  deleteSession: (id: string) =>
    request<{ ok: boolean }>(`/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getExportUrl: (id: string, format: 'csv' | 'json') =>
    `${BASE_API}/sessions/${encodeURIComponent(id)}/export?format=${format}`,
};
