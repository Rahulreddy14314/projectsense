import { WsEnvelope } from '../types/sense';

export interface WsClientCallbacks {
  onMessage: (msg: WsEnvelope) => void;
  onStatusChange: (connected: boolean) => void;
}

export class SenseWsClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private closedManually = false;
  private callbacks: WsClientCallbacks;

  constructor(callbacks: WsClientCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(): void {
    this.closedManually = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.closedManually) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onStatusChange(true);
    };

    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as WsEnvelope;
        this.callbacks.onMessage(parsed);
      } catch {
        // ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.callbacks.onStatusChange(false);
      this.ws = null;
      if (!this.closedManually) {
        this.scheduleReconnect();
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || this.closedManually) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, 1500);
  }

  public dispose(): void {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
