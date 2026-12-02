import React, { useEffect, useRef, useState } from 'react';
import { useSense } from '../context/SenseContext';
import { useCanvasSize } from '../hooks/useCanvasSize';
import { BandValues, SimulatorPreset, TelemetryFrame } from '../types/sense';

const BAND_META: Array<{
  key: keyof BandValues;
  label: string;
  color: string;
  rgb: string;
}> = [
  { key: 'delta', label: 'DELTA', color: '#8E9AAF', rgb: '142, 154, 175' },
  { key: 'alpha', label: 'ALPHA', color: '#56CFE1', rgb: '86, 207, 225' },
  { key: 'beta', label: 'BETA', color: '#F2EFE9', rgb: '242, 239, 233' },
  { key: 'gamma', label: 'GAMMA', color: '#D9A441', rgb: '217, 164, 65' },
];

const SIM_PRESETS: Array<{ preset: SimulatorPreset; label: string }> = [
  { preset: 'BASELINE_CALM', label: 'Calm' },
  { preset: 'EYES_CLOSED_ALPHA', label: 'Eyes Closed' },
  { preset: 'SMR_MOTOR_IMAGERY', label: 'SMR Intent' },
  { preset: 'PRE_FATIGUE_DRIFT', label: 'Pre-Fatigue' },
  { preset: 'ARTIFACT_TAPPING', label: 'Tap Artifact' },
  { preset: 'ARTIFACT_JAW_CLENCH', label: 'Jaw Clench' },
  { preset: 'ARTIFACT_HEAD_NOD', label: 'Head Nod' },
  { preset: 'ARTIFACT_DISCONNECT', label: 'Disconnect >80 mV' },
];

type OscLayout = 'overlay' | 'split';

interface OscilloscopeCanvasProps {
  tall?: boolean;
}

export const OscilloscopeCanvas: React.FC<OscilloscopeCanvasProps> = ({ tall = false }) => {
  const {
    ringBufferRef,
    latestFrame,
    config,
    connectionStatus,
    webSerialActive,
    activePreset,
    paused,
    setPaused,
    yAxisAuto,
    setYAxisAuto,
    updateConfig,
    injectSimulator,
  } = useSense();

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useCanvasSize(wrapperRef, canvasRef);

  const hoverXRef = useRef<number | null>(null);
  const smoothMaxRef = useRef<number>(120);
  const laneMaxRef = useRef<[number, number, number, number]>([60, 80, 120, 60]);
  const draggingThreshRef = useRef<boolean>(false);
  const nearThreshRef = useRef<boolean>(false);
  const lastCommitRef = useRef<number>(0);

  const [layoutMode, setLayoutMode] = useState<OscLayout>('overlay');
  const [cursorStyle, setCursorStyle] = useState<'crosshair' | 'ns-resize'>('crosshair');
  const [visibleBands, setVisibleBands] = useState<Record<keyof BandValues, boolean>>({
    delta: true,
    alpha: true,
    beta: true,
    gamma: true,
  });
  const [hoveredBand, setHoveredBand] = useState<keyof BandValues | null>(null);

  const layoutRef = useRef<OscLayout>('overlay');
  const visibleRef = useRef(visibleBands);
  const hoveredRef = useRef<keyof BandValues | null>(null);
  const threshRef = useRef(config.betaThreshold);
  const yAutoRef = useRef(yAxisAuto);
  const privacyRef = useRef(config.privacyEnterpriseMode);

  useEffect(() => {
    layoutRef.current = layoutMode;
  }, [layoutMode]);

  useEffect(() => {
    visibleRef.current = visibleBands;
  }, [visibleBands]);

  useEffect(() => {
    hoveredRef.current = hoveredBand;
  }, [hoveredBand]);

  useEffect(() => {
    if (!draggingThreshRef.current) {
      threshRef.current = config.betaThreshold;
    }
  }, [config.betaThreshold]);

  useEffect(() => {
    yAutoRef.current = yAxisAuto;
  }, [yAxisAuto]);

  useEffect(() => {
    privacyRef.current = config.privacyEnterpriseMode;
  }, [config.privacyEnterpriseMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const render = () => {
      const ctx = canvas.getContext('2d');
      const { width, height, dpr } = sizeRef.current;
      if (ctx && width > 0 && height > 0) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#0A0A09';
        ctx.fillRect(0, 0, width, height);

        if (!privacyRef.current) {
          smoothMaxRef.current = drawOscilloscope(
            ctx,
            width,
            height,
            ringBufferRef.current,
            layoutRef.current,
            visibleRef.current,
            hoveredRef.current,
            threshRef.current,
            yAutoRef.current,
            smoothMaxRef.current,
            laneMaxRef.current,
            hoverXRef.current,
            nearThreshRef.current || draggingThreshRef.current,
          );
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [ringBufferRef, sizeRef]);

  const computeThresholdFromY = (localY: number): number | null => {
    const { height } = sizeRef.current;
    if (height <= 40) return null;
    const padTop = 16;
    const padBottom = 26;
    const plotH = Math.max(40, height - padTop - padBottom);

    if (layoutRef.current === 'overlay') {
      const maxVal = smoothMaxRef.current;
      const ratio = 1 - (localY - padTop) / plotH;
      return Math.round(Math.max(10, Math.min(300, ratio * maxVal)));
    }
    const laneGap = 8;
    const laneH = (plotH - laneGap * 3) / 4;
    const betaTop = padTop + 2 * (laneH + laneGap);
    const betaMax = laneMaxRef.current[2];
    const ratio = 1 - (localY - betaTop) / laneH;
    return Math.round(Math.max(10, Math.min(300, ratio * betaMax)));
  };

  const isNearThresholdLine = (localY: number): boolean => {
    const { height } = sizeRef.current;
    if (height <= 40) return false;
    const padTop = 16;
    const padBottom = 26;
    const plotH = Math.max(40, height - padTop - padBottom);
    const thresh = threshRef.current;

    if (layoutRef.current === 'overlay') {
      const maxVal = smoothMaxRef.current;
      const ty = padTop + plotH - Math.max(0, Math.min(1, thresh / maxVal)) * plotH;
      return Math.abs(localY - ty) <= 8;
    }
    const laneGap = 8;
    const laneH = (plotH - laneGap * 3) / 4;
    const betaTop = padTop + 2 * (laneH + laneGap);
    const betaMax = laneMaxRef.current[2];
    const ty = betaTop + laneH - Math.max(0, Math.min(1, thresh / betaMax)) * laneH;
    return Math.abs(localY - ty) <= 7;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (config.privacyEnterpriseMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    if (isNearThresholdLine(localY)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      draggingThreshRef.current = true;
      setCursorStyle('ns-resize');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    hoverXRef.current = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    if (draggingThreshRef.current) {
      const nextVal = computeThresholdFromY(localY);
      if (nextVal !== null) {
        threshRef.current = nextVal;
        const now = Date.now();
        if (now - lastCommitRef.current > 120) {
          lastCommitRef.current = now;
          void updateConfig({ betaThreshold: nextVal });
        }
      }
      return;
    }

    const near = isNearThresholdLine(localY);
    nearThreshRef.current = near;
    setCursorStyle(near ? 'ns-resize' : 'crosshair');
  };

  const handlePointerUp = () => {
    if (draggingThreshRef.current) {
      draggingThreshRef.current = false;
      void updateConfig({ betaThreshold: threshRef.current });
    }
  };

  const isLiveHardware = connectionStatus.mode === 'LIVE_SERIAL' || webSerialActive;

  return (
    <div className="w-full">
      {/* Legend & Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex flex-wrap items-center gap-5">
          {BAND_META.map((b) => {
            const val = latestFrame?.clean[b.key] ?? 0;
            const active = visibleBands[b.key];
            return (
              <button
                key={b.key}
                type="button"
                aria-label={`Toggle ${b.label} band`}
                onClick={() => setVisibleBands((prev) => ({ ...prev, [b.key]: !prev[b.key] }))}
                onMouseEnter={() => setHoveredBand(b.key)}
                onMouseLeave={() => setHoveredBand(null)}
                className={`inline-flex items-baseline gap-2 transition-opacity ${
                  active ? 'opacity-100' : 'opacity-35'
                }`}
              >
                <span
                  className="inline-block w-2.5 h-2.5 shrink-0"
                  style={{ backgroundColor: b.color }}
                />
                <span className="mono-index text-[#B5B0A6]">{b.label}</span>
                <span className="mono-index text-[#F2EFE9]">
                  {config.privacyEnterpriseMode ? '—' : `${val.toFixed(1)} a.u.`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 mono-index">
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              aria-label="Overlay mode"
              onClick={() => setLayoutMode('overlay')}
              className={`pb-0.5 border-b transition-colors ${
                layoutMode === 'overlay'
                  ? 'text-[#F2EFE9] border-[#F2EFE9]'
                  : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
              }`}
            >
              OVERLAY
            </button>
            <span className="text-[#9C988F]">|</span>
            <button
              type="button"
              aria-label="Split 4-lane mode"
              onClick={() => setLayoutMode('split')}
              className={`pb-0.5 border-b transition-colors ${
                layoutMode === 'split'
                  ? 'text-[#F2EFE9] border-[#F2EFE9]'
                  : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
              }`}
            >
              SPLIT-4
            </button>
          </div>

          <button
            type="button"
            aria-label={paused ? 'Resume oscilloscope' : 'Pause oscilloscope'}
            onClick={() => setPaused(!paused)}
            className={`pb-0.5 border-b transition-colors ${
              paused
                ? 'text-[#E85D2A] border-[#E85D2A]'
                : 'text-[#B5B0A6] border-transparent hover:text-[#F2EFE9]'
            }`}
          >
            {paused ? 'RESUME [SPACE]' : 'PAUSE [SPACE]'}
          </button>

          <button
            type="button"
            aria-label="Toggle Y axis auto scaling"
            onClick={() => setYAxisAuto(!yAxisAuto)}
            className="pb-0.5 border-b border-transparent text-[#B5B0A6] hover:text-[#F2EFE9] transition-colors"
          >
            {yAxisAuto ? 'AUTO-Y' : 'FIXED-Y'}
          </button>

          <button
            type="button"
            aria-label="Toggle MAC filter"
            onClick={() => void updateConfig({ macEnabled: !config.macEnabled })}
            className={`pb-0.5 border-b transition-colors ${
              config.macEnabled
                ? 'text-[#F2EFE9] border-[#F2EFE9]'
                : 'text-[#E85D2A] border-[#E85D2A]'
            }`}
          >
            MAC {config.macEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Locked-Height Canvas Wrapper */}
      <div
        ref={wrapperRef}
        className={`relative w-full ${
          tall ? 'h-[420px] xl:h-[520px]' : 'h-[340px] xl:h-[420px]'
        } overflow-hidden border-t border-b border-[rgba(242,239,233,0.14)] bg-[#0A0A09]`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            hoverXRef.current = null;
            nearThreshRef.current = false;
            if (!draggingThreshRef.current) setCursorStyle('crosshair');
          }}
          style={{ cursor: cursorStyle }}
          className="absolute inset-0 block w-full h-full touch-none"
        />

        {config.privacyEnterpriseMode && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0A0A09]/95 px-6 text-center">
            <p className="font-display text-2xl sm:text-3xl text-[#F2EFE9]">
              Raw bio-signals are retained locally.
            </p>
            <p className="mono-index text-[#B5B0A6] mt-2">
              Aggregated safety indices only.
            </p>
          </div>
        )}
      </div>

      {/* Bottom Whisper Toolbar */}
      <div className="py-3 border-b border-[rgba(242,239,233,0.14)] flex flex-wrap items-center justify-between gap-3">
        {!isLiveHardware ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="mono-index text-[#9C988F] mr-1">INJECT:</span>
            {SIM_PRESETS.map((item) => {
              const active = activePreset === item.preset;
              return (
                <button
                  key={item.preset}
                  type="button"
                  onClick={() => void injectSimulator(item.preset, 10)}
                  className={`px-2.5 py-1 rounded-[2px] border text-xs font-mono uppercase tracking-[0.1em] transition-colors ${
                    active
                      ? 'border-[#F2EFE9] text-[#F2EFE9] bg-[#111110]'
                      : 'border-[rgba(242,239,233,0.16)] text-[#B5B0A6] hover:text-[#F2EFE9] hover:border-[rgba(242,239,233,0.35)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mono-index text-[#B5B0A6]">
            UART {connectionStatus.baudRate} · RX {webSerialActive ? 'WEB' : connectionStatus.rxRateHz} HZ · AD8232 STREAM
          </div>
        )}

        <div className="mono-index text-[#9C988F]">
          DRAG TRIGGER LINE · {config.betaThreshold.toFixed(1)} a.u.
        </div>
      </div>
    </div>
  );
};

function drawOscilloscope(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frames: TelemetryFrame[],
  layoutMode: OscLayout,
  visible: Record<keyof BandValues, boolean>,
  hoveredBand: keyof BandValues | null,
  betaThreshold: number,
  yAuto: boolean,
  prevSmoothMax: number,
  laneMaxRef: [number, number, number, number],
  hoverX: number | null,
  threshActive: boolean,
): number {
  const padLeft = 58;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 26;
  const plotW = Math.max(40, width - padLeft - padRight);
  const plotH = Math.max(40, height - padTop - padBottom);

  // Auto-fit always includes trigger threshold
  let targetMax = Math.max(200, Math.ceil((betaThreshold * 1.15) / 25) * 25);
  if (yAuto && frames.length > 0) {
    let peak = 25;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i].clean;
      if (visible.delta && f.delta > peak) peak = f.delta;
      if (visible.alpha && f.alpha > peak) peak = f.alpha;
      if (visible.beta && f.beta > peak) peak = f.beta;
      if (visible.gamma && f.gamma > peak) peak = f.gamma;
    }
    targetMax = Math.max(40, Math.ceil((Math.max(peak, betaThreshold * 1.15) * 1.12) / 10) * 10);
  }
  const maxVal = yAuto
    ? prevSmoothMax + (targetMax - prevSmoothMax) * 0.08
    : prevSmoothMax + (targetMax - prevSmoothMax) * 0.18;

  const capacity = 300;
  const count = frames.length;
  const stepX = plotW / (capacity - 1);
  const startOffset = capacity - count;

  if (layoutMode === 'overlay') {
    const yFor = (val: number) =>
      padTop + plotH - Math.max(0, Math.min(1, val / maxVal)) * plotH;

    // 1px hairline gridlines & 12px mono Y labels in a.u.
    ctx.save();
    ctx.font = '12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#9C988F';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const val = (maxVal / yTicks) * i;
      const y = yFor(val);
      ctx.strokeStyle =
        i === 0 ? 'rgba(242, 239, 233, 0.2)' : 'rgba(242, 239, 233, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillText(i === yTicks ? `${val.toFixed(0)} a.u.` : val.toFixed(0), padLeft - 8, y);
    }
    ctx.restore();

    if (count >= 2) {
      drawSmrTicks(ctx, frames, betaThreshold, padLeft, padTop, plotH, stepX, startOffset);
    }

    drawThresholdLine(
      ctx,
      betaThreshold,
      yFor(betaThreshold),
      padLeft,
      padTop,
      plotW,
      plotH,
      threshActive,
    );

    if (count >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(padLeft, padTop, plotW, plotH);
      ctx.clip();

      for (const band of BAND_META) {
        if (!visible[band.key]) continue;
        const dimmed = hoveredBand !== null && hoveredBand !== band.key;
        const points: Array<{ x: number; y: number }> = new Array(count);
        for (let i = 0; i < count; i++) {
          points[i] = {
            x: padLeft + (startOffset + i) * stepX,
            y: yFor(frames[i].clean[band.key]),
          };
        }
        drawBandCurve(ctx, points, band, padTop + plotH, dimmed);
      }
      ctx.restore();
    }
  } else {
    // SPLIT-4: Each lane has its own independent auto-fit scale and zero baseline
    const laneGap = 8;
    const laneH = Math.max(24, (plotH - laneGap * 3) / 4);

    if (count >= 2) {
      drawSmrTicks(ctx, frames, betaThreshold, padLeft, padTop, plotH, stepX, startOffset);
    }

    BAND_META.forEach((band, idx) => {
      const laneTop = padTop + idx * (laneH + laneGap);
      const laneBot = laneTop + laneH;
      const dimmed = hoveredBand !== null && hoveredBand !== band.key;

      let laneTargetMax = band.key === 'beta' ? Math.max(100, betaThreshold * 1.15) : 100;
      if (yAuto && count > 0) {
        let bandPeak = 15;
        for (let i = 0; i < count; i++) {
          const val = frames[i].clean[band.key];
          if (val > bandPeak) bandPeak = val;
        }
        laneTargetMax =
          band.key === 'beta'
            ? Math.max(bandPeak * 1.15, betaThreshold * 1.15)
            : Math.max(25, bandPeak * 1.18);
      }
      const laneMax = laneMaxRef[idx] + (laneTargetMax - laneMaxRef[idx]) * 0.08;
      laneMaxRef[idx] = laneMax;

      ctx.save();
      ctx.strokeStyle = 'rgba(242, 239, 233, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, laneBot - 4);
      ctx.lineTo(padLeft + plotW, laneBot - 4);
      ctx.stroke();

      ctx.font = '12px "JetBrains Mono", monospace';
      ctx.fillStyle = band.color;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(band.label, padLeft - 8, laneTop + laneH / 2);

      const val = count > 0 ? frames[count - 1].clean[band.key] : 0;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#B5B0A6';
      ctx.fillText(`${val.toFixed(1)} a.u. (0–${laneMax.toFixed(0)})`, padLeft + 6, laneTop + 3);

      if (band.key === 'beta') {
        const ty = laneBot - 4 - Math.max(0, Math.min(1, betaThreshold / laneMax)) * (laneH - 12);
        drawThresholdLine(ctx, betaThreshold, ty, padLeft, laneTop, plotW, laneH, threshActive);
      }

      if (count >= 2 && visible[band.key]) {
        ctx.beginPath();
        ctx.rect(padLeft, laneTop, plotW, laneH);
        ctx.clip();
        const points: Array<{ x: number; y: number }> = new Array(count);
        for (let i = 0; i < count; i++) {
          const ratio = Math.max(0, Math.min(1, frames[i].clean[band.key] / laneMax));
          points[i] = {
            x: padLeft + (startOffset + i) * stepX,
            y: laneBot - 4 - ratio * (laneH - 14),
          };
        }
        drawBandCurve(ctx, points, band, laneBot - 4, dimmed);
      }
      ctx.restore();
    });
  }

  // Time axis labels (12px)
  ctx.save();
  ctx.font = '12px "JetBrains Mono", monospace';
  ctx.fillStyle = '#9C988F';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i <= 6; i++) {
    const x = padLeft + (plotW / 6) * i;
    ctx.fillText(`${(-((6 - i) * 1.0)).toFixed(0)}s`, x, padTop + plotH + 6);
  }
  ctx.restore();

  // Hover crosshair readout (12px)
  if (hoverX !== null && count >= 2 && hoverX >= padLeft && hoverX <= padLeft + plotW) {
    const idxFloat = (hoverX - padLeft) / stepX - startOffset;
    const idx = Math.round(idxFloat);
    if (idx >= 0 && idx < count) {
      const f = frames[idx];
      const snapX = padLeft + (startOffset + idx) * stepX;

      ctx.save();
      ctx.strokeStyle = 'rgba(242, 239, 233, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(snapX, padTop);
      ctx.lineTo(snapX, padTop + plotH);
      ctx.stroke();

      const boxW = 205;
      const boxH = 88;
      const bx = snapX + boxW + 14 > width ? snapX - boxW - 10 : snapX + 10;
      const by = padTop + 8;

      ctx.fillStyle = '#111110';
      ctx.strokeStyle = 'rgba(242, 239, 233, 0.25)';
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.font = '12px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#B5B0A6';
      ctx.fillText(new Date(f.timestamp).toLocaleTimeString(), bx + 8, by + 7);
      ctx.fillStyle = '#8E9AAF';
      ctx.fillText(`Δ ${f.clean.delta.toFixed(1)}`, bx + 8, by + 26);
      ctx.fillStyle = '#56CFE1';
      ctx.fillText(`α ${f.clean.alpha.toFixed(1)}`, bx + 104, by + 26);
      ctx.fillStyle = '#F2EFE9';
      ctx.fillText(`β ${f.clean.beta.toFixed(1)}`, bx + 8, by + 45);
      ctx.fillStyle = '#D9A441';
      ctx.fillText(`γ ${f.clean.gamma.toFixed(1)}`, bx + 104, by + 45);
      ctx.fillStyle = '#B5B0A6';
      ctx.fillText(`ESI ${f.esiMv.toFixed(1)}mV · ${f.nlmsScale}x`, bx + 8, by + 64);
      ctx.restore();
    }
  }

  return maxVal;
}

function drawSmrTicks(
  ctx: CanvasRenderingContext2D,
  frames: TelemetryFrame[],
  betaThreshold: number,
  padLeft: number,
  padTop: number,
  plotH: number,
  stepX: number,
  startOffset: number,
): void {
  ctx.save();
  ctx.font = '12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  let wasAbove = false;
  for (let i = 0; i < frames.length; i++) {
    const above = frames[i].clean.beta >= betaThreshold;
    if (above && !wasAbove) {
      const x = padLeft + (startOffset + i) * stepX;
      ctx.strokeStyle = 'rgba(232, 93, 42, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + plotH);
      ctx.stroke();

      ctx.fillStyle = '#E85D2A';
      ctx.fillText('SMR', x + 3, padTop + 2);
    }
    wasAbove = above;
  }
  ctx.restore();
}

function drawThresholdLine(
  ctx: CanvasRenderingContext2D,
  betaThreshold: number,
  threshY: number,
  padLeft: number,
  padTop: number,
  plotW: number,
  plotH: number,
  threshActive: boolean,
): void {
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = threshActive ? '#F2EFE9' : 'rgba(242, 239, 233, 0.5)';
  ctx.lineWidth = threshActive ? 1.5 : 1;
  ctx.beginPath();
  ctx.moveTo(padLeft, threshY);
  ctx.lineTo(padLeft + plotW, threshY);
  ctx.stroke();
  ctx.setLineDash([]);

  const text = `TRIGGER ${betaThreshold.toFixed(1)} a.u.`;
  ctx.font = '12px "JetBrains Mono", monospace';
  const w = ctx.measureText(text).width + 12;
  const x = padLeft + plotW - w - 2;
  const y = Math.max(padTop + 2, Math.min(padTop + plotH - 19, threshY - 19));

  ctx.fillStyle = '#111110';
  ctx.strokeStyle = threshActive ? '#F2EFE9' : 'rgba(242, 239, 233, 0.28)';
  ctx.lineWidth = 1;
  ctx.fillRect(x, y, w, 18);
  ctx.strokeRect(x, y, w, 18);

  ctx.fillStyle = '#F2EFE9';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + 9);
  ctx.restore();
}

function drawBandCurve(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  band: { color: string; rgb: string },
  baselineY: number,
  dimmed: boolean,
): void {
  const count = points.length;

  if (!dimmed) {
    const grad = ctx.createLinearGradient(0, baselineY - 140, 0, baselineY);
    grad.addColorStop(0, `rgba(${band.rgb}, 0.06)`);
    grad.addColorStop(1, `rgba(${band.rgb}, 0.0)`);
    ctx.save();
    ctx.beginPath();
    traceSmoothPath(ctx, points);
    ctx.lineTo(points[count - 1].x, baselineY);
    ctx.lineTo(points[0].x, baselineY);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = dimmed ? 0.18 : 1.0;
  ctx.strokeStyle = band.color;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  traceSmoothPath(ctx, points);
  ctx.stroke();
  ctx.restore();
}

function traceSmoothPath(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
): void {
  const count = points.length;
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < count; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const midX = (prev.x + curr.x) * 0.5;
    const midY = (prev.y + curr.y) * 0.5;
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
  }
  ctx.lineTo(points[count - 1].x, points[count - 1].y);
}
