import React, { useCallback, useEffect, useRef } from 'react';
import { useCanvasSize } from '../hooks/useCanvasSize';
import { TelemetryFrame } from '../types/sense';

interface ReplayCanvasProps {
  frames: TelemetryFrame[];
  playIndex: number;
}

export const ReplayCanvas: React.FC<ReplayCanvasProps> = ({ frames, playIndex }) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const framesRef = useRef(frames);
  const playIdxRef = useRef(playIndex);
  framesRef.current = frames;
  playIdxRef.current = playIndex;

  const draw = useCallback((width: number, height: number, dpr: number) => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0A0A09';
    ctx.fillRect(0, 0, width, height);

    const list = framesRef.current;
    if (list.length < 2) {
      ctx.fillStyle = '#9C988F';
      ctx.font = '12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SELECT A SESSION TO REPLAY', width / 2, height / 2);
      return;
    }

    const padL = 56;
    const padR = 14;
    const padT = 16;
    const padB = 22;
    const plotW = Math.max(40, width - padL - padR);
    const plotH = Math.max(40, height - padT - padB);

    let maxVal = 120;
    for (const f of list) {
      maxVal = Math.max(maxVal, f.clean.delta, f.clean.alpha, f.clean.beta, f.clean.gamma);
    }
    maxVal = Math.ceil((maxVal * 1.1) / 25) * 25;

    const yFor = (v: number) => padT + plotH - (Math.max(0, v) / maxVal) * plotH;

    ctx.strokeStyle = 'rgba(242, 239, 233, 0.08)';
    ctx.lineWidth = 1;
    ctx.font = '12px "JetBrains Mono", monospace';
    ctx.fillStyle = '#9C988F';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const val = (maxVal / 4) * i;
      const y = yFor(val);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillText(i === 4 ? `${val.toFixed(0)} a.u.` : val.toFixed(0), padL - 6, y);
    }

    const series: Array<{ key: 'delta' | 'alpha' | 'beta' | 'gamma'; color: string }> = [
      { key: 'delta', color: '#8E9AAF' },
      { key: 'alpha', color: '#56CFE1' },
      { key: 'beta', color: '#F2EFE9' },
      { key: 'gamma', color: '#D9A441' },
    ];

    const count = list.length;
    for (const s of series) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = padL + (i / (count - 1)) * plotW;
        const y = yFor(list[i].clean[s.key]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    const cursorX = padL + (playIdxRef.current / Math.max(1, count - 1)) * plotW;
    ctx.strokeStyle = '#E85D2A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cursorX, padT);
    ctx.lineTo(cursorX, padT + plotH);
    ctx.stroke();
  }, []);

  const sizeRef = useCanvasSize(wrapperRef, canvasRef, (size) => {
    draw(size.width, size.height, size.dpr);
  });

  useEffect(() => {
    const s = sizeRef.current;
    draw(s.width, s.height, s.dpr);
  }, [frames, playIndex, draw, sizeRef]);

  return (
    <div
      ref={wrapperRef}
      className="relative w-full h-[240px] overflow-hidden border-t border-b border-[rgba(242,239,233,0.14)] bg-[#0A0A09]"
    >
      <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />
    </div>
  );
};
