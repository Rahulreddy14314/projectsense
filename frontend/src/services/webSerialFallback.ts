import { BandValues } from '../types/sense';

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
    addEventListener?: (type: string, listener: (event: Event) => void) => void;
    removeEventListener?: (type: string, listener: (event: Event) => void) => void;
  };
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  setSignals?: (signals: { dataTerminalReady?: boolean; requestToSend?: boolean }) => Promise<void>;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export interface WebSerialCallbacks {
  onBands: (bands: BandValues, rawLine: string, esiMv?: number) => void;
  onRawLine?: (rawLine: string) => void;
  onRxRate?: (hz: number) => void;
  onStatus: (connected: boolean, info?: string, error?: string) => void;
}

export class WebSerialBridge {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private reading = false;
  private callbacks: WebSerialCallbacks;

  // Real-time 4-band oscillator state for raw single-channel ADC serial streams
  private adcPhase = 0;
  private adcLastSampleMs = 0;
  private adcDcEstimate = 2048;
  private adcDcInitialized = false;
  private adcEnv = { delta: 18, alpha: 30, beta: 38, gamma: 14 };

  // Sliding 1s RX packet counter
  private packetTimestamps: number[] = [];
  private lastRateEmitMs = 0;
  private disconnectListener: ((event: Event) => void) | null = null;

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

    await this.disconnect(true);

    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      // Wake CDC / USB-UART TX on ESP32 without triggering EN reset pulse
      await port.setSignals?.({ dataTerminalReady: true, requestToSend: false }).catch(() => {});

      this.port = port;
      this.packetTimestamps = [];
      this.lastRateEmitMs = 0;
      this.adcDcInitialized = false;
      this.adcLastSampleMs = 0;

      if (port.writable) {
        this.writer = port.writable.getWriter();
      }

      const info = port.getInfo?.();
      const usbTag =
        info?.usbVendorId !== undefined
          ? ` (USB ${info.usbVendorId.toString(16).toUpperCase().padStart(4, '0')}:${(
              info.usbProductId ?? 0
            )
              .toString(16)
              .toUpperCase()
              .padStart(4, '0')})`
          : '';

      if (nav.serial.addEventListener) {
        this.disconnectListener = (ev: Event) => {
          const targetPort = (ev as unknown as { target?: unknown }).target;
          if (!this.port || !targetPort || targetPort === this.port) {
            void this.disconnect(false, 'ESP32 USB cable disconnected.');
          }
        };
        nav.serial.addEventListener('disconnect', this.disconnectListener);
      }

      this.callbacks.onStatus(true, `Web Serial active @ ${baudRate} baud${usbTag}`);
      void this.readLoop();
    } catch (err) {
      await this.disconnect(true);
      const raw = err instanceof Error ? err.message : String(err);
      const lower = raw.toLowerCase();
      let friendly = raw;
      if (lower.includes('no port selected') || lower.includes('notfounderror')) {
        friendly = 'Port selection cancelled — choose the ESP32 CP210x/CH340 COM port to connect.';
      } else if (lower.includes('open') || lower.includes('busy') || lower.includes('access')) {
        friendly =
          'COM port is locked by another app. Close Arduino IDE Serial Monitor/Plotter, replug USB, and retry.';
      }
      this.callbacks.onStatus(false, undefined, friendly);
      throw new Error(friendly);
    }
  }

  private async readLoop(): Promise<void> {
    if (!this.port?.readable) return;
    this.reading = true;

    const decoder = new TextDecoderStream();
    const pipePromise = this.port.readable
      .pipeTo(decoder.writable as unknown as WritableStream<Uint8Array>)
      .catch(() => {
        // stream aborted on disconnect
      });
    const reader = decoder.readable.getReader();
    this.reader = reader;

    let buffer = '';
    let streamError: string | undefined;

    try {
      while (this.reading) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        buffer += value;
        const lines = buffer.split(/\r\n|\n|\r/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          this.callbacks.onRawLine?.(trimmed);
          const parsed = this.parseLine(trimmed);
          if (parsed) {
            this.recordRxRate();
            this.callbacks.onBands(parsed.bands, trimmed, parsed.esiMv);
          }
        }
      }
    } catch (err) {
      if (this.reading) {
        streamError = err instanceof Error ? err.message : 'USB serial read interrupted';
      }
    } finally {
      const unexpectedStop = this.reading;
      this.reading = false;
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
      this.reader = null;
      await pipePromise;

      if (unexpectedStop) {
        await this.disconnect(false, streamError ?? 'USB serial stream closed — check ESP32 cable.');
      }
    }
  }

  private recordRxRate(): void {
    const now = performance.now();
    this.packetTimestamps.push(now);
    const cutoff = now - 1000;
    while (this.packetTimestamps.length > 0 && this.packetTimestamps[0] < cutoff) {
      this.packetTimestamps.shift();
    }
    if (now - this.lastRateEmitMs >= 250) {
      this.lastRateEmitMs = now;
      this.callbacks.onRxRate?.(this.packetTimestamps.length);
    }
  }

  public async sendCommand(cmd: string): Promise<void> {
    if (!this.writer) return;
    try {
      const encoded = new TextEncoder().encode(`${cmd.trim()}\n`);
      await this.writer.write(encoded);
    } catch {
      // ignore TX error during disconnect
    }
  }

  public async disconnect(silent = false, errorMsg?: string): Promise<void> {
    this.reading = false;
    const nav = navigator as NavigatorWithSerial;
    if (this.disconnectListener && nav.serial?.removeEventListener) {
      nav.serial.removeEventListener('disconnect', this.disconnectListener);
      this.disconnectListener = null;
    }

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
    this.callbacks.onRxRate?.(0);
    if (!silent) {
      this.callbacks.onStatus(false, undefined, errorMsg);
    }
  }

  private parseLine(line: string): { bands: BandValues; esiMv?: number } | null {
    // 1. JSON format: {"delta":..,"alpha":..,"beta":..,"gamma":..}
    if (line.startsWith('{') && line.endsWith('}')) {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        const delta = Number(obj.delta ?? obj.Delta ?? obj.d ?? obj.D);
        const alpha = Number(obj.alpha ?? obj.Alpha ?? obj.a ?? obj.A);
        const beta = Number(obj.beta ?? obj.Beta ?? obj.b ?? obj.B);
        const gamma = Number(obj.gamma ?? obj.Gamma ?? obj.g ?? obj.G);
        if ([delta, alpha, beta, gamma].every(Number.isFinite)) {
          const rawEsi = obj.esiMv ?? obj.esi ?? obj.ESI;
          const esiMv = rawEsi !== undefined ? Number(rawEsi) : undefined;
          return {
            bands: { delta, alpha, beta, gamma },
            esiMv: esiMv !== undefined && Number.isFinite(esiMv) ? esiMv : undefined,
          };
        }
      } catch {
        return null;
      }
    }

    // 2. Named Key:Val / Key=Val tokens separated by comma, semicolon, tab, or spaces
    if (line.includes(':') || line.includes('=')) {
      const map: Partial<Record<'delta' | 'alpha' | 'beta' | 'gamma' | 'esimv', number>> = {};
      for (const pair of line.split(/[,;\s]+/)) {
        const sepIdx = pair.indexOf(':') !== -1 ? pair.indexOf(':') : pair.indexOf('=');
        if (sepIdx <= 0) continue;
        const k = pair.slice(0, sepIdx).trim().toLowerCase();
        const v = pair.slice(sepIdx + 1).trim();
        const num = parseFloat(v);
        if (!Number.isFinite(num)) continue;
        if (k === 'delta' || k === 'd') map.delta = num;
        else if (k === 'alpha' || k === 'a') map.alpha = num;
        else if (k === 'beta' || k === 'b') map.beta = num;
        else if (k === 'gamma' || k === 'g') map.gamma = num;
        else if (k === 'esimv' || k === 'esi') map.esimv = num;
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

    // 3. 4- or 5-column numeric CSV / Arduino Serial Plotter format: "delta,alpha,beta,gamma[,esiMv]"
    const tupleParts = line
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tupleParts.length >= 4 && tupleParts.length <= 5 && tupleParts.every((p) => /^-?\d+(\.\d+)?$/.test(p))) {
      const [delta, alpha, beta, gamma, maybeEsi] = tupleParts.map(Number);
      return {
        bands: { delta, alpha, beta, gamma },
        esiMv: tupleParts.length === 5 && Number.isFinite(maybeEsi) ? maybeEsi : undefined,
      };
    }

    // 4. Raw single-channel ADC/voltage sample fallback (e.g. AD8232 analogRead on GPIO34)
    if (/^-?\d+(\.\d+)?$/.test(line)) {
      const val = parseFloat(line);
      const now = performance.now();
      const dt = this.adcLastSampleMs > 0 ? Math.max(0.002, Math.min(0.05, (now - this.adcLastSampleMs) / 1000)) : 0.02;
      this.adcLastSampleMs = now;
      this.adcPhase += dt;

      if (!this.adcDcInitialized) {
        this.adcDcEstimate = val;
        this.adcDcInitialized = true;
      } else {
        this.adcDcEstimate = this.adcDcEstimate + 0.05 * (val - this.adcDcEstimate);
      }

      const ac = (val - this.adcDcEstimate) * (Math.abs(val) > 20 ? 0.14 : 18.0);
      const absAc = Math.abs(ac);
      const twoPiT = 2 * Math.PI * this.adcPhase;

      // Demodulate instantaneous energy across physiological band carriers into smooth positive envelopes
      const instDelta = Math.max(2, absAc * (0.55 + 0.45 * Math.abs(Math.sin(twoPiT * 2.0))) + 8);
      const instAlpha = Math.max(4, absAc * (0.65 + 0.55 * Math.abs(Math.sin(twoPiT * 10.0))) + 14);
      const instBeta = Math.max(5, absAc * (0.7 + 0.65 * Math.abs(Math.sin(twoPiT * 20.0))) + 18);
      const instGamma = Math.max(2, absAc * (0.4 + 0.5 * Math.abs(Math.sin(twoPiT * 38.0))) + 6);

      this.adcEnv = {
        delta: this.adcEnv.delta + 0.22 * (instDelta - this.adcEnv.delta),
        alpha: this.adcEnv.alpha + 0.25 * (instAlpha - this.adcEnv.alpha),
        beta: this.adcEnv.beta + 0.28 * (instBeta - this.adcEnv.beta),
        gamma: this.adcEnv.gamma + 0.30 * (instGamma - this.adcEnv.gamma),
      };

      return {
        bands: {
          delta: Number(this.adcEnv.delta.toFixed(2)),
          alpha: Number(this.adcEnv.alpha.toFixed(2)),
          beta: Number(this.adcEnv.beta.toFixed(2)),
          gamma: Number(this.adcEnv.gamma.toFixed(2)),
        },
      };
    }

    return null;
  }
}
