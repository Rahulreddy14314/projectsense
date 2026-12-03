import React, { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useSense } from '../context/SenseContext';
import { apiClient } from '../services/apiClient';
import { WebSerialBridge } from '../services/webSerialFallback';
import { SerialPortInfo } from '../types/sense';

export const HardwareDrawer: React.FC = () => {
  const {
    hardwareModalOpen,
    setHardwareModalOpen,
    connectionStatus,
    wsConnected,
    webSerialActive,
    webSerialInfo,
    webSerialError,
    webSerialPreviewLines,
    connectWebSerial,
    disconnectWebSerial,
    addToast,
  } = useSense();

  const [tab, setTab] = useState<'backend' | 'webserial'>(() =>
    !wsConnected && WebSerialBridge.isSupported() ? 'webserial' : 'backend',
  );
  const [backendReachable, setBackendReachable] = useState<boolean>(wsConnected);
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [serialAvailable, setSerialAvailable] = useState(true);
  const [selectedPort, setSelectedPort] = useState('');
  const [baudRate, setBaudRate] = useState(115200);
  const [loadingPorts, setLoadingPorts] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const scanPorts = useCallback(async () => {
    setLoadingPorts(true);
    setLocalError(null);
    try {
      const res = await apiClient.getPorts();
      setBackendReachable(true);
      setSerialAvailable(res.serialAvailable);
      setPorts(res.ports);
      if (res.ports.length > 0) {
        const esp = res.ports.find((p) => p.isLikelyEsp32) ?? res.ports[0];
        setSelectedPort((prev) => prev || esp.path);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to scan serial ports';
      const isStaticHost =
        msg.includes('404') || msg.toLowerCase().includes('failed to fetch') || !wsConnected;
      if (isStaticHost) {
        setBackendReachable(false);
        setPorts([]);
        setLocalError(null);
        if (WebSerialBridge.isSupported()) {
          setTab('webserial');
        }
      } else {
        setBackendReachable(true);
        setLocalError(msg);
      }
    } finally {
      setLoadingPorts(false);
    }
  }, [wsConnected]);

  useEffect(() => {
    if (hardwareModalOpen) {
      void scanPorts();
    }
  }, [hardwareModalOpen, scanPorts]);

  if (!hardwareModalOpen) return null;

  const handleConnect = async () => {
    if (!selectedPort) return;
    setConnecting(true);
    setLocalError(null);
    try {
      await apiClient.connectHardware(selectedPort, baudRate);
      addToast('success', `Connected ${selectedPort} @ ${baudRate} baud`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      setLocalError(msg);
      addToast('error', msg);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setConnecting(true);
    try {
      await apiClient.disconnectHardware();
      addToast('info', 'DISCONNECTED · FELL BACK TO SIMULATOR');
    } finally {
      setConnecting(false);
    }
  };

  const rawLines = (connectionStatus.recentRawLines ?? []).slice(0, 12);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65"
      onClick={() => setHardwareModalOpen(false)}
    >
      <aside
        data-lenis-prevent
        role="dialog"
        aria-label="Hardware Serial Setup"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:w-[460px] h-full bg-[#111110] text-[#F2EFE9] border-l border-[rgba(242,239,233,0.14)] flex flex-col overflow-y-auto"
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-[rgba(242,239,233,0.14)]">
          <div>
            <div className="mono-index text-[#B5B0A6]">HARDWARE BRIDGE</div>
            <div className="font-display text-3xl text-[#F2EFE9] mt-1">ESP32 Serial Link</div>
          </div>
          <button
            type="button"
            aria-label="Close hardware drawer"
            onClick={() => setHardwareModalOpen(false)}
            className="p-1.5 border border-[rgba(242,239,233,0.2)] rounded-[2px] text-[#B5B0A6] hover:text-[#F2EFE9]"
          >
            <X className="w-4 h-4" strokeWidth={1.35} />
          </button>
        </div>

        <div className="px-6 py-4 border-b border-[rgba(242,239,233,0.14)] space-y-2 mono-index text-[#B5B0A6]">
          <div>01 BATTERY-ONLY LAPTOP (REF IEC 60601-1)</div>
          <div>02 CLOSE ARDUINO IDE SERIAL MONITOR / PLOTTER</div>
          <div>03 SELECT CP210X PORT @ 115200</div>
        </div>

        <div className="px-6 pt-4 flex items-center gap-6 border-b border-[rgba(242,239,233,0.14)] mono-index">
          <button
            type="button"
            onClick={() => setTab('backend')}
            className={`pb-3 border-b transition-colors ${
              tab === 'backend'
                ? 'text-[#F2EFE9] border-[#F2EFE9]'
                : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
            }`}
          >
            BACKEND SERIAL BRIDGE
          </button>
          <button
            type="button"
            onClick={() => setTab('webserial')}
            className={`pb-3 border-b transition-colors ${
              tab === 'webserial'
                ? 'text-[#F2EFE9] border-[#F2EFE9]'
                : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
            }`}
          >
            DIRECT WEB SERIAL
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {tab === 'backend' ? (
            <>
              <div className="flex items-center justify-between gap-3 mono-index">
                <span className="text-[#B5B0A6]">PORTS ({ports.length})</span>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Serial baud rate"
                    value={baudRate}
                    onChange={(e) => setBaudRate(Number(e.target.value))}
                    className="bg-[#0A0A09] border border-[rgba(242,239,233,0.2)] rounded-[2px] px-2 py-1 text-[#F2EFE9]"
                  >
                    <option value={115200}>115200</option>
                    <option value={230400}>230400</option>
                    <option value={9600}>9600</option>
                  </select>
                  <button
                    type="button"
                    disabled={loadingPorts}
                    onClick={() => void scanPorts()}
                    className="px-2.5 py-1 rounded-[2px] border border-[rgba(242,239,233,0.22)] text-[#F2EFE9] hover:border-[#F2EFE9]"
                  >
                    {loadingPorts ? 'SCANNING...' : 'REFRESH PORTS'}
                  </button>
                </div>
              </div>

              {!backendReachable ? (
                <div className="p-4 border border-[rgba(242,239,233,0.18)] text-sm text-[#B5B0A6] space-y-3">
                  <div>
                    Local Node COM bridge not detected on this host. On hosted HTTPS sites like{' '}
                    <span className="text-[#F2EFE9]">projectsense.vercel.app</span>, browsers cannot
                    reach a server-side COM daemon — connect directly over USB using{' '}
                    <span className="text-[#F2EFE9]">Direct Web Serial</span> instead.
                  </div>
                  {WebSerialBridge.isSupported() && (
                    <button
                      type="button"
                      onClick={() => setTab('webserial')}
                      className="mono-index px-3 py-1.5 rounded-[2px] border border-[#F2EFE9] text-[#F2EFE9]"
                    >
                      OPEN DIRECT WEB SERIAL →
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {!serialAvailable && (
                    <div className="p-3 border border-[#E85D2A] text-sm text-[#E85D2A]">
                      Node SerialPort driver unavailable on this host. Use Direct Web Serial or Lab
                      Simulator.
                    </div>
                  )}

                  {ports.length === 0 ? (
                    <div className="p-5 border border-[rgba(242,239,233,0.14)] text-sm text-[#B5B0A6] space-y-2">
                      <div>No USB-Serial COM ports detected.</div>
                      <div className="text-[#9C988F]">
                        Verify a data-capable Micro-USB cable (not charge-only) and CP210x / CH340
                        drivers.
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-[rgba(242,239,233,0.12)] border-t border-b border-[rgba(242,239,233,0.14)] max-h-44 overflow-y-auto">
                      {ports.map((p) => {
                        const selected = selectedPort === p.path;
                        return (
                          <button
                            key={p.path}
                            type="button"
                            onClick={() => setSelectedPort(p.path)}
                            className={`w-full text-left py-3 px-2 transition-colors ${
                              selected ? 'bg-[#0A0A09]' : 'hover:bg-[#0A0A09]/60'
                            }`}
                          >
                            <div className="flex items-center justify-between mono-index">
                              <span className="text-[#F2EFE9]">{p.path}</span>
                              {p.isLikelyEsp32 && (
                                <span className="text-[#B8F135]">CP210X / ESP32</span>
                              )}
                            </div>
                            <div className="text-sm text-[#B5B0A6] mt-1 truncate">
                              {p.friendlyName || p.manufacturer || 'Serial Device'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {(localError || connectionStatus.error) && (
                    <div className="p-3 border border-[#E85D2A] text-sm text-[#E85D2A] space-y-1">
                      <div>{localError || connectionStatus.error}</div>
                      <div className="text-[#B5B0A6]">
                        Close Arduino IDE Serial Monitor/Plotter, check for a data-capable USB cable,
                        or reconnect the unplugged ESP32.
                      </div>
                    </div>
                  )}

                  <div className="border-t border-b border-[rgba(242,239,233,0.14)] py-3">
                    <div className="flex items-center justify-between mono-index text-[#9C988F] mb-2">
                      <span>RAW UART PREVIEW (LAST 12 LINES)</span>
                      <span className={connectionStatus.serialConnected ? 'text-[#B8F135]' : ''}>
                        {connectionStatus.serialConnected
                          ? `${connectionStatus.portPath} · ${connectionStatus.rxRateHz} HZ`
                          : 'IDLE'}
                      </span>
                    </div>
                    <div className="h-28 overflow-y-auto font-mono text-xs text-[#56CFE1] space-y-0.5">
                      {rawLines.length === 0 ? (
                        <div className="text-[#9C988F]">
                          {connectionStatus.lastRawLine ||
                            'Awaiting Delta:..,Alpha:..,Beta:..,Gamma:.. lines'}
                        </div>
                      ) : (
                        rawLines.map((line, i) => (
                          <div key={i} className="truncate">
                            {line}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 mono-index">
                    {connectionStatus.serialConnected ? (
                      <button
                        type="button"
                        disabled={connecting}
                        onClick={() => void handleDisconnect()}
                        className="px-4 py-2 rounded-[2px] border border-[#E85D2A] text-[#E85D2A]"
                      >
                        DISCONNECT {connectionStatus.portPath}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!selectedPort || connecting}
                        onClick={() => void handleConnect()}
                        className="px-4 py-2 rounded-[2px] border border-[#F2EFE9] text-[#F2EFE9] disabled:opacity-35"
                      >
                        {connecting ? 'CONNECTING...' : `CONNECT ${selectedPort || 'PORT'}`}
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <div className="space-y-4">
              {!WebSerialBridge.isSupported() ? (
                <div className="p-4 border border-[#E85D2A] text-sm text-[#E85D2A]">
                  Direct Web Serial requires desktop Google Chrome or Microsoft Edge.
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3 mono-index">
                    <span className="text-[#B5B0A6]">USB-UART BAUD</span>
                    <select
                      aria-label="Web Serial baud rate"
                      value={baudRate}
                      onChange={(e) => setBaudRate(Number(e.target.value))}
                      className="bg-[#0A0A09] border border-[rgba(242,239,233,0.2)] rounded-[2px] px-2 py-1 text-[#F2EFE9]"
                    >
                      <option value={115200}>115200</option>
                      <option value={230400}>230400</option>
                      <option value={9600}>9600</option>
                    </select>
                  </div>

                  <p className="text-sm text-[#B5B0A6] leading-relaxed">
                    Connects directly from browser to your ESP32 CP210x / CH340 port at {baudRate}{' '}
                    baud. Close Arduino IDE Serial Monitor/Plotter first to avoid port locks.
                  </p>
                  <div className="mono-index text-[#9C988F]">
                    PARSES: Delta:..,Alpha:..,Beta:..,Gamma:.. · JSON · 4-COL CSV · RAW ADC
                  </div>

                  {webSerialError && (
                    <div className="p-3 border border-[#E85D2A] text-sm text-[#E85D2A]">
                      {webSerialError}
                    </div>
                  )}
                  {webSerialActive && (
                    <div className="p-3 border border-[rgba(242,239,233,0.28)] mono-index flex items-center justify-between gap-2 text-[#B8F135]">
                      <span>{webSerialInfo || 'WEB SERIAL ACTIVE'}</span>
                      <span>RX {connectionStatus.rxRateHz} HZ</span>
                    </div>
                  )}
                  <div className="border-t border-b border-[rgba(242,239,233,0.14)] py-2">
                    <div className="flex items-center justify-between mono-index text-[#9C988F] mb-1.5">
                      <span>RAW UART PREVIEW (LAST 12 LINES)</span>
                      <span className={webSerialActive ? 'text-[#B8F135]' : ''}>
                        {webSerialActive ? `${connectionStatus.rxRateHz} HZ` : 'IDLE'}
                      </span>
                    </div>
                    <div className="h-28 overflow-y-auto font-mono text-xs text-[#56CFE1] space-y-0.5">
                      {webSerialPreviewLines.length === 0 ? (
                        <span className="text-[#9C988F]">
                          Click CONNECT WEB SERIAL below and choose USB Serial / CP210x port.
                        </span>
                      ) : (
                        webSerialPreviewLines.slice(0, 12).map((l, idx) => (
                          <div key={idx} className="truncate">
                            {l}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex justify-end mono-index">
                    {webSerialActive ? (
                      <button
                        type="button"
                        onClick={() => void disconnectWebSerial()}
                        className="px-4 py-2 rounded-[2px] border border-[#E85D2A] text-[#E85D2A]"
                      >
                        DISCONNECT WEB SERIAL
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void connectWebSerial(baudRate)}
                        className="px-4 py-2 rounded-[2px] border border-[#F2EFE9] text-[#F2EFE9] hover:bg-[#F2EFE9] hover:text-[#0A0A09] transition-colors"
                      >
                        CONNECT WEB SERIAL
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-[rgba(242,239,233,0.14)] space-y-2 mono-index">
            <div className="text-[#9C988F]">ALPHA PROTOTYPE PINOUT</div>
            <div className="text-[#B5B0A6] leading-relaxed">
              AD8232 GND → ESP32 GND · 3.3V → 3V3 · OUTPUT → D34 · D2 LED · D25 HAPTIC
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};
