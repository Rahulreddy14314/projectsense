import { BandValues } from '../types/sense';

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export interface WebSerialCallbacks {
  onBands: (bands: BandValues, rawLine: string, esiMv?: number) => void;
  onStatus: (connected: boolean, info?: string, error?: string) => void;
}

export class WebSerialBridge {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reading = false;
  private callbacks: WebSerialCallbacks;
  private rawHistory: number[] = [];

  constructor(callbacks: WebSerialCallbacks) {
    this.callbacks = callbacks;
  }

  public static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  public async connect(baudRate = 115200): Promise<void> {
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      throw new Error('Web Serial API is not supported in this browser. Use Chrome or Edge.');
    }

    await this.disconnect();

    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      this.port = port;

      if (port.writable) {
        this.writer = port.writable.getWriter();
      }

      this.callbacks.onStatus(true, `Web Serial active @ ${baudRate} baud`);
      void this.readLoop();
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const friendly =
        raw.toLowerCase().includes('open') || raw.toLowerCase().includes('busy')
          ? 'Port is locked by another app. Close Arduino IDE Serial Monitor/Plotter first and retry.'
          : raw;
      this.callbacks.onStatus(false, undefined, friendly);
      throw new Error(friendly);
    }
  }

  private async readLoop(): Promise<void> {
    if (!this.port?.readable) return;
    this.reading = true;

    const decoder = new TextDecoderStream();
    const pipePromise = this.port.readable.pipeTo(decoder.writable as unknown as WritableStream<Uint8Array>).catch(() => {
      // stream aborted on disconnect
    });
    const reader = decoder.readable.getReader();
    this.reader = reader;

    let buffer = '';
    try {
      while (this.reading) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const parsed = this.parseLine(trimmed);
          if (parsed) {
            this.callbacks.onBands(parsed.bands, trimmed, parsed.esiMv);
          }
        }
      }
    } catch (err) {
      if (this.reading) {
        this.callbacks.onStatus(
          false,
          undefined,
          `Web Serial read interrupted: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    } finally {
      reader.releaseLock();
      this.reader = null;
      await pipePromise;
    }
  }

  public async sendCommand(cmd: string): Promise<void> {
    if (!this.writer) return;
    const encoded = new TextEncoder().encode(`${cmd.trim()}\n`);
    await this.writer.write(encoded);
  }

  public async disconnect(): Promise<void> {
    this.reading = false;
    if (this.reader) {
      try {
        await this.reader.cancel();
      } catch {
        // ignore cancel error
      }
      this.reader = null;
    }
    if (this.writer) {
      try {
        this.writer.releaseLock();
      } catch {
        // ignore
      }
      this.writer = null;
    }
    if (this.port) {
      try {
        await this.port.close();
      } catch {
        // ignore
      }
      this.port = null;
    }
    this.callbacks.onStatus(false);
  }

  private parseLine(line: string): { bands: BandValues; esiMv?: number } | null {
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        const delta = Number(obj.delta ?? obj.Delta);
        const alpha = Number(obj.alpha ?? obj.Alpha);
        const beta = Number(obj.beta ?? obj.Beta);
        const gamma = Number(obj.gamma ?? obj.Gamma);
        if ([delta, alpha, beta, gamma].every(Number.isFinite)) {
          const esiMv = obj.esiMv !== undefined ? Number(obj.esiMv) : undefined;
          return { bands: { delta, alpha, beta, gamma }, esiMv: Number.isFinite(esiMv) ? esiMv : undefined };
        }
      } catch {
        return null;
      }
    }

    if (line.includes(':')) {
      const map: Partial<Record<'delta' | 'alpha' | 'beta' | 'gamma' | 'esimv', number>> = {};
      for (const pair of line.split(',')) {
        const [k, v] = pair.split(':');
        if (!k || v === undefined) continue;
        const key = k.trim().toLowerCase();
        const num = parseFloat(v.trim());
        if (!Number.isFinite(num)) continue;
        if (key === 'delta' || key === 'alpha' || key === 'beta' || key === 'gamma' || key === 'esimv') {
          map[key] = num;
        }
      }
      if (
        map.delta !== undefined &&
        map.alpha !== undefined &&
        map.beta !== undefined &&
        map.gamma !== undefined
      ) {
        return {
          bands: { delta: map.delta, alpha: map.alpha, beta: map.beta, gamma: map.gamma },
          esiMv: map.esimv,
        };
      }
    }

    if (/^-?\d+(\.\d+)?$/.test(line)) {
      const val = parseFloat(line);
      const centered = val > 500 ? (val - 2048) * 0.08 : val;
      this.rawHistory.push(centered);
      if (this.rawHistory.length > 24) this.rawHistory.shift();
      const spread =
        this.rawHistory.length > 1
          ? Math.max(...this.rawHistory) - Math.min(...this.rawHistory)
          : 15;
      return {
        bands: {
          delta: Number((14 + spread * 0.35).toFixed(2)),
          alpha: Number((22 + spread * 0.45).toFixed(2)),
          beta: Number((28 + spread * 0.55).toFixed(2)),
          gamma: Number((10 + spread * 0.25).toFixed(2)),
        },
      };
    }

    return null;
  }
}
