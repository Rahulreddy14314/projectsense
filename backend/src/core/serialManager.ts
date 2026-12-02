import { AuditCategory, AuditSeverity, BandValues, ConnectionStatus, SerialPortInfo } from '../types/sense';
import { DspInputSample } from './dspEngine';

type SerialPortModule = typeof import('serialport');
type ReadlineModule = typeof import('@serialport/parser-readline');

let SerialPortClass: SerialPortModule['SerialPort'] | null = null;
let ReadlineParserClass: ReadlineModule['ReadlineParser'] | null = null;
let serialLoadError: string | undefined;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sp = require('serialport') as SerialPortModule;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rl = require('@serialport/parser-readline') as ReadlineModule;
  SerialPortClass = sp.SerialPort;
  ReadlineParserClass = rl.ReadlineParser;
} catch (err) {
  serialLoadError = err instanceof Error ? err.message : 'serialport module unavailable';
}

export interface SerialManagerCallbacks {
  onSample: (sample: DspInputSample) => void;
  onStatusChange: (status: ConnectionStatus) => void;
  onAuditEvent?: (
    severity: AuditSeverity,
    category: AuditCategory,
    message: string,
    details?: Record<string, unknown>,
  ) => void;
}

const ESP32_KEYWORDS = ['cp210', 'silicon labs', 'ch340', 'ftdi', 'usb-serial', 'uart', 'espressif'];
const ESP32_VIDS = new Set(['10c4', '1a86', '0403', '303a']);

export class SerialManager {
  private port: InstanceType<NonNullable<SerialPortModule['SerialPort']>> | null = null;
  private status: ConnectionStatus;
  private callbacks: SerialManagerCallbacks;
  private rxCountWindow = 0;
  private rxTimer: NodeJS.Timeout | null = null;

  // Lightweight rolling state for single-number raw ADC fallback
  private rawAdcHistory: number[] = [];

  constructor(callbacks: SerialManagerCallbacks) {
    this.callbacks = callbacks;
    this.status = {
      mode: 'SIMULATOR',
      serialConnected: false,
      serialAvailable: Boolean(SerialPortClass && ReadlineParserClass),
      portPath: null,
      baudRate: 115200,
      rxRateHz: 0,
      recentRawLines: [],
      error: serialLoadError,
    };

    this.rxTimer = setInterval(() => {
      const rate = this.rxCountWindow;
      this.rxCountWindow = 0;
      if (this.status.serialConnected) {
        this.status = { ...this.status, rxRateHz: rate };
        this.callbacks.onStatusChange(this.getStatus());
      } else if (!this.status.serialConnected && this.status.rxRateHz !== 0) {
        this.status = { ...this.status, rxRateHz: 0 };
        this.callbacks.onStatusChange(this.getStatus());
      }
    }, 1000);
  }

  public getStatus(): ConnectionStatus {
    return { ...this.status };
  }

  public setMode(mode: 'SIMULATOR' | 'LIVE_SERIAL'): ConnectionStatus {
    this.status = { ...this.status, mode };
    this.callbacks.onStatusChange(this.getStatus());
    return this.getStatus();
  }

  public async listPorts(): Promise<SerialPortInfo[]> {
    if (!SerialPortClass) return [];
    try {
      const ports = await SerialPortClass.list();
      return ports.map((p) => {
        const meta = `${p.manufacturer ?? ''} ${(p as { friendlyName?: string }).friendlyName ?? ''}`.toLowerCase();
        const vid = (p.vendorId ?? '').toLowerCase();
        const isLikelyEsp32 =
          ESP32_VIDS.has(vid) || ESP32_KEYWORDS.some((kw) => meta.includes(kw));
        return {
          path: p.path,
          manufacturer: p.manufacturer,
          friendlyName: (p as { friendlyName?: string }).friendlyName,
          vendorId: p.vendorId,
          productId: p.productId,
          isLikelyEsp32,
        };
      });
    } catch (err) {
      this.callbacks.onAuditEvent?.(
        'WARN',
        'HARDWARE',
        `COM port scan error: ${err instanceof Error ? err.message : String(err)}`,
      );
      return [];
    }
  }

  public async connect(path: string, baudRate = 115200): Promise<ConnectionStatus> {
    if (!SerialPortClass || !ReadlineParserClass) {
      throw new Error('SerialPort driver is not initialized on this host.');
    }

    await this.disconnect(true);

    return new Promise<ConnectionStatus>((resolve, reject) => {
      if (!SerialPortClass || !ReadlineParserClass) {
        reject(new Error('SerialPort unavailable'));
        return;
      }

      const port = new SerialPortClass({
        path,
        baudRate,
        autoOpen: false,
      });

      const parser = port.pipe(new ReadlineParserClass({ delimiter: '\n' }));

      port.open((err) => {
        if (err) {
          const msg = this.formatSerialError(err.message, path);
          this.status = {
            ...this.status,
            serialConnected: false,
            portPath: null,
            error: msg,
          };
          this.callbacks.onStatusChange(this.getStatus());
          this.callbacks.onAuditEvent?.('CRITICAL', 'HARDWARE', msg, { path, baudRate });
          reject(new Error(msg));
          return;
        }

        this.port = port;
        this.status = {
          ...this.status,
          mode: 'LIVE_SERIAL',
          serialConnected: true,
          portPath: path,
          baudRate,
          rxRateHz: 0,
          error: undefined,
        };
        this.callbacks.onStatusChange(this.getStatus());
        this.callbacks.onAuditEvent?.(
          'SUCCESS',
          'HARDWARE',
          `Connected to ESP32 serial stream on ${path} @ ${baudRate} baud.`,
          { path, baudRate },
        );
        resolve(this.getStatus());
      });

      parser.on('data', (rawLine: string) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return;
        const clipped = trimmed.slice(0, 120);
        this.status.lastRawLine = clipped;
        this.status.recentRawLines = [clipped, ...(this.status.recentRawLines ?? [])].slice(0, 15);
        const parsed = this.parseSerialLine(trimmed);
        if (parsed) {
          this.rxCountWindow += 1;
          this.callbacks.onSample(parsed);
        }
      });

      port.on('error', (err) => {
        const msg = this.formatSerialError(err.message, path);
        this.handleUnexpectedDisconnect(msg);
      });

      port.on('close', () => {
        if (this.port === port) {
          this.handleUnexpectedDisconnect(`Serial link ${path} closed (cable unplugged or device reset).`);
        }
      });
    });
  }

  public async disconnect(silent = false): Promise<ConnectionStatus> {
    const activePort = this.port;
    this.port = null;

    if (activePort && activePort.isOpen) {
      await new Promise<void>((resolve) => {
        activePort.close(() => resolve());
      });
    }

    const prevPath = this.status.portPath;
    this.status = {
      ...this.status,
      serialConnected: false,
      portPath: null,
      rxRateHz: 0,
      error: undefined,
    };
    this.callbacks.onStatusChange(this.getStatus());

    if (!silent && prevPath) {
      this.callbacks.onAuditEvent?.('INFO', 'HARDWARE', `Disconnected from serial port ${prevPath}.`);
    }
    return this.getStatus();
  }

  public sendCommand(cmd: string): void {
    if (!this.port || !this.port.isOpen || this.status.mode !== 'LIVE_SERIAL') {
      return;
    }
    try {
      this.port.write(`${cmd.trim()}\n`, (err) => {
        if (err) {
          this.callbacks.onAuditEvent?.(
            'WARN',
            'HARDWARE',
            `Serial TX error for "${cmd}": ${err.message}`,
          );
        }
      });
    } catch {
      // Ignore transient write errors on abrupt cable unplug
    }
  }

  public parseSerialLine(line: string): DspInputSample | null {
    const now = Date.now();
    const trimmed = line.trim();
    if (!trimmed) return null;

    // 1. JSON Format: {"delta":12.34,"alpha":45.67,"beta":78.90,"gamma":23.45,"esiMv":2.1}
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, unknown>;
        const delta = Number(obj.delta ?? obj.Delta);
        const alpha = Number(obj.alpha ?? obj.Alpha);
        const beta = Number(obj.beta ?? obj.Beta);
        const gamma = Number(obj.gamma ?? obj.Gamma);
        if ([delta, alpha, beta, gamma].every((v) => Number.isFinite(v))) {
          const esiVal = obj.esiMv !== undefined ? Number(obj.esiMv) : undefined;
          return {
            timestamp: now,
            source: 'ESP32_SERIAL',
            raw: { delta, alpha, beta, gamma },
            esiMv: esiVal !== undefined && Number.isFinite(esiVal) ? esiVal : undefined,
            esiMode: esiVal !== undefined && Number.isFinite(esiVal) ? 'SIMULATED_1KHZ_DRL' : 'ALPHA_ESTIMATED',
          };
        }
      } catch {
        return null;
      }
    }

    // 2. Primary Firmware Format: Delta:12.34,Alpha:45.67,Beta:78.90,Gamma:23.45
    if (trimmed.includes(':')) {
      const pairs = trimmed.split(',');
      const map: Partial<Record<'delta' | 'alpha' | 'beta' | 'gamma' | 'esimv', number>> = {};
      for (const pair of pairs) {
        const [rawKey, rawVal] = pair.split(':');
        if (!rawKey || rawVal === undefined) continue;
        const key = rawKey.trim().toLowerCase();
        const val = parseFloat(rawVal.trim());
        if (!Number.isFinite(val)) continue;
        if (key === 'delta' || key === 'alpha' || key === 'beta' || key === 'gamma' || key === 'esimv') {
          map[key] = val;
        }
      }
      if (
        map.delta !== undefined &&
        map.alpha !== undefined &&
        map.beta !== undefined &&
        map.gamma !== undefined
      ) {
        return {
          timestamp: now,
          source: 'ESP32_SERIAL',
          raw: {
            delta: map.delta,
            alpha: map.alpha,
            beta: map.beta,
            gamma: map.gamma,
          },
          esiMv: map.esimv,
          esiMode: map.esimv !== undefined ? 'SIMULATED_1KHZ_DRL' : 'ALPHA_ESTIMATED',
        };
      }
    }

    // 3. Raw Single-Number Fallback: 2048 (12-bit ESP32 ADC)
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const val = parseFloat(trimmed);
      if (!Number.isFinite(val)) return null;
      const bands = this.estimateBandsFromRawAdc(val);
      return {
        timestamp: now,
        source: 'ESP32_SERIAL',
        raw: bands,
        esiMode: 'ALPHA_ESTIMATED',
      };
    }

    return null;
  }

  private estimateBandsFromRawAdc(adcVal: number): BandValues {
    // Center around 12-bit midpoint (2048) if > 500 else treat as centered microvolts
    const centered = adcVal > 500 ? (adcVal - 2048) * 0.08 : adcVal;
    this.rawAdcHistory.push(centered);
    if (this.rawAdcHistory.length > 32) {
      this.rawAdcHistory.shift();
    }

    const n = this.rawAdcHistory.length;
    if (n < 4) {
      return { delta: 15, alpha: 25, beta: 30, gamma: 12 };
    }

    // Simple multi-scale finite difference energy proxy across rolling window
    let lowEnergy = 0;
    let midEnergy = 0;
    let highEnergy = 0;
    let ultraEnergy = 0;

    for (let i = 1; i < n; i++) {
      const d1 = Math.abs(this.rawAdcHistory[i] - this.rawAdcHistory[i - 1]);
      ultraEnergy += d1;
      if (i >= 2) {
        highEnergy += Math.abs(this.rawAdcHistory[i] - this.rawAdcHistory[i - 2]);
      }
      if (i >= 4) {
        midEnergy += Math.abs(this.rawAdcHistory[i] - this.rawAdcHistory[i - 4]);
      }
      if (i >= 8) {
        lowEnergy += Math.abs(this.rawAdcHistory[i] - this.rawAdcHistory[i - 8]);
      }
    }

    return {
      delta: Number((10 + (lowEnergy / n) * 0.9).toFixed(2)),
      alpha: Number((14 + (midEnergy / n) * 1.1).toFixed(2)),
      beta: Number((16 + (highEnergy / n) * 1.25).toFixed(2)),
      gamma: Number((8 + (ultraEnergy / n) * 1.1).toFixed(2)),
    };
  }

  private handleUnexpectedDisconnect(reason: string): void {
    this.port = null;
    this.status = {
      ...this.status,
      serialConnected: false,
      portPath: null,
      rxRateHz: 0,
      mode: 'SIMULATOR',
      error: reason,
    };
    this.callbacks.onStatusChange(this.getStatus());
    this.callbacks.onAuditEvent?.('CRITICAL', 'HARDWARE', `${reason} Auto-switched to LAB SIMULATOR.`);
  }

  private formatSerialError(rawMsg: string, path: string): string {
    const lower = rawMsg.toLowerCase();
    if (lower.includes('access denied') || lower.includes('busy') || lower.includes('cannot open')) {
      return `Port ${path} is locked by another app. Close Arduino IDE Serial Monitor/Plotter and retry.`;
    }
    return `Serial error on ${path}: ${rawMsg}`;
  }

  public async dispose(): Promise<void> {
    if (this.rxTimer) {
      clearInterval(this.rxTimer);
      this.rxTimer = null;
    }
    await this.disconnect(true);
  }
}
