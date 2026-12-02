import React, { useEffect, useRef, useState } from 'react';
import { useSense } from '../context/SenseContext';
import { useCanvasSize } from '../hooks/useCanvasSize';
import { BandValues, TelemetryFrame } from '../types/sense';
import { DataTag } from './DataTag';

type ChannelKey = 'composite' | keyof BandValues;

export const DspLabCanvas: React.FC = () => {
  const { ringBufferRef, config, latestFrame } = useSense();
  const [channel, setChannel] = useState<ChannelKey>('composite');

  const rawWrapRef = useRef<HTMLDivElement | null>(null);
  const rawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cleanWrapRef = useRef<HTMLDivElement | null>(null);
  const cleanCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const rawSizeRef = useCanvasSize(rawWrapRef, rawCanvasRef);
  const cleanSizeRef = useCanvasSize(cleanWrapRef, cleanCanvasRef);

  const channelRef = useRef<ChannelKey>('composite');
  const macRef = useRef(config.macEnabled);

  useEffect(() => {
    channelRef.current = channel;
  }, [channel]);

  useEffect(() => {
    macRef.current = config.macEnabled;
  }, [config.macEnabled]);

  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const frames = ringBufferRef.current;
      let peak = 60;
      for (let i = 0; i < frames.length; i++) {
        const r = pickVal(frames[i].raw, channelRef.current);
        const c = pickVal(frames[i].clean, channelRef.current);
        if (r > peak) peak = r;
        if (c > peak) peak = c;
      }
      const maxVal = Math.ceil((peak * 1.12) / 25) * 25;

      const rawCanvas = rawCanvasRef.current;
      const rawCtx = rawCanvas?.getContext('2d');
      const rs = rawSizeRef.current;
      if (rawCtx && rs.width > 0 && rs.height > 0) {
        rawCtx.setTransform(rs.dpr, 0, 0, rs.dpr, 0, 0);
        drawLane(
          rawCtx,
          rs.width,
          rs.height,
          frames,
          maxVal,
          '#D9A441',
          'RAW INPUT (a.u.)',
          (f) => pickVal(f.raw, channelRef.current),
        );
      }

      const cleanCanvas = cleanCanvasRef.current;
      const cleanCtx = cleanCanvas?.getContext('2d');
      const cs = cleanSizeRef.current;
      if (cleanCtx && cs.width > 0 && cs.height > 0) {
        cleanCtx.setTransform(cs.dpr, 0, 0, cs.dpr, 0, 0);
        drawLane(
          cleanCtx,
          cs.width,
          cs.height,
          frames,
          maxVal,
          macRef.current ? '#56CFE1' : '#9C988F',
          macRef.current ? 'MAC CLEANED (64-TAP NLMS + HAMPEL 3.0 MAD)' : 'MAC BYPASSED',
          (f) => pickVal(f.clean, channelRef.current),
        );
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [cleanSizeRef, rawSizeRef, ringBufferRef]);

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
        <span className="mono-index text-[#B5B0A6]">
          SYNCHRONIZED RAW VS. MAC-CLEANED WAVEFORMS
        </span>
        <div className="flex items-center gap-3 mono-index">
          {(['composite', 'alpha', 'beta', 'delta'] as ChannelKey[]).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChannel(ch)}
              className={`pb-0.5 border-b transition-colors ${
                channel === ch
                  ? 'text-[#F2EFE9] border-[#F2EFE9]'
                  : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
              }`}
            >
              {ch}
            </button>
          ))}
        </div>
      </div>

      {/* Stacked Raw Canvas (h-[200px] locked wrapper) */}
      <div
        ref={rawWrapRef}
        className="relative w-full h-[200px] overflow-hidden border-t border-[rgba(242,239,233,0.14)] bg-[#0A0A09]"
      >
        <canvas ref={rawCanvasRef} className="absolute inset-0 block w-full h-full" />
      </div>

      {/* Thin Divider Carrying Live dB & % Suppression Readout */}
      <div className="py-2 px-3 border-t border-b border-[rgba(242,239,233,0.14)] bg-[#111110] flex flex-wrap items-center justify-between gap-2 mono-index">
        <span className="text-[#B5B0A6] inline-flex items-center gap-2">
          SUPPRESSION:{' '}
          <span className="text-[#F2EFE9]">{(latestFrame?.attenuationDb ?? 0).toFixed(2)} dB</span>
          <DataTag tag="LIVE" />
        </span>
        <span className="text-[#B5B0A6]">
          ATTENUATION:{' '}
          <span className="text-[#56CFE1]">{(latestFrame?.attenuationPct ?? 0).toFixed(1)}%</span>
        </span>
        <span className="text-[#B5B0A6]">
          HAMPEL MAD:{' '}
          <span className="text-[#F2EFE9]">{(latestFrame?.hampelReplacedPct ?? 0).toFixed(2)}%</span>
        </span>
      </div>

      {/* Stacked Clean Canvas (h-[200px] locked wrapper) */}
      <div
        ref={cleanWrapRef}
        className="relative w-full h-[200px] overflow-hidden border-b border-[rgba(242,239,233,0.14)] bg-[#0A0A09]"
      >
        <canvas ref={cleanCanvasRef} className="absolute inset-0 block w-full h-full" />
      </div>
    </div>
  );
};

function pickVal(b: BandValues, ch: ChannelKey): number {
  if (ch === 'composite') return (b.delta + b.alpha + b.beta + b.gamma) / 4;
  return b[ch];
}

function drawLane(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frames: TelemetryFrame[],
  maxVal: number,
  color: string,
  label: string,
  getter: (f: TelemetryFrame) => number,
): void {
  ctx.fillStyle = '#0A0A09';
  ctx.fillRect(0, 0, width, height);

  const padL = 52;
  const padR = 14;
  const padT = 26;
  const padB = 12;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(40, height - padT - padB);

  ctx.strokeStyle = 'rgba(242, 239, 233, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, padT + plotH);
  ctx.lineTo(padL + plotW, padT + plotH);
  ctx.stroke();

  ctx.font = '12px "JetBrains Mono", monospace';
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(label, padL, 6);

  ctx.fillStyle = '#9C988F';
  ctx.textAlign = 'right';
  ctx.fillText(maxVal.toFixed(0), padL - 6, padT);
  ctx.fillText('0', padL - 6, padT + plotH - 10);

  if (frames.length < 2) return;

  const capacity = 300;
  const count = frames.length;
  const stepX = plotW / (capacity - 1);
  const startOffset = capacity - count;

  ctx.save();
  ctx.beginPath();
  ctx.rect(padL, padT, plotW, plotH);
  ctx.clip();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const x = padL + (startOffset + i) * stepX;
    const v = Math.max(0, Math.min(maxVal, getter(frames[i])));
    const y = padT + plotH - (v / maxVal) * plotH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}
