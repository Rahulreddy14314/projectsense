import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useSense } from '../context/SenseContext';
import { useCanvasSize } from '../hooks/useCanvasSize';
import { useReducedMotion } from '../hooks/useLenis';
import { DataTag } from '../instrument/DataTag';

interface HeroProps {
  onSkipToInstrument: () => void;
}

const CHAIN_NODES = [
  { id: 'ELE', label: 'ELE (In-Ear)', detail: 'Dry Ag/AgCl' },
  { id: 'INA', label: 'INA', detail: 'CMRR > 110 dB · TARGET' },
  { id: 'BPF', label: '0.5–40 Hz', detail: '4-Band Butterworth' },
  { id: 'NLMS', label: 'NLMS', detail: '64-Tap Adaptive (1×–15×)' },
  { id: 'HAMPEL', label: 'Hampel', detail: '3.0 MAD · 0.5 s' },
  { id: 'BLE', label: 'BLE 5.2', detail: 'Edge Telemetry' },
  { id: 'BELT', label: 'BELT', detail: '8-Node LRA (<10 ms) · TARGET' },
];

export const Hero: React.FC<HeroProps> = ({ onSkipToInstrument }) => {
  const { ringBufferRef, latestFrame, paused } = useSense();
  const sectionRef = useRef<HTMLElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Half device pixel ratio for low-overhead generative hero canvas
  const sizeRef = useCanvasSize(wrapperRef, canvasRef, undefined, 0.5);
  const textRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !textRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.hero-reveal',
        { y: 20, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.95,
          stagger: 0.1,
          ease: 'power3.out',
        },
      );
    }, textRef);

    return () => ctx.revert();
  }, [reduced]);

  // 30 FPS capped generative canvas, paused automatically when off-screen
  useEffect(() => {
    const canvas = canvasRef.current;
    const section = sectionRef.current;
    if (!canvas || !section) return;

    let rafId = 0;
    let phase = 0;
    let smoothAmp = 14;
    let lastDrawMs = 0;
    let inView = true;

    const drawFrame = () => {
      const ctx = canvas.getContext('2d');
      const { width, height, dpr } = sizeRef.current;
      if (!ctx || width <= 0 || height <= 0) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0A0A09';
      ctx.fillRect(0, 0, width, height);

      const buf = ringBufferRef.current;
      const latest = buf[buf.length - 1];
      const energy = latest
        ? (latest.clean.alpha + latest.clean.beta + latest.clean.delta * 0.5) / 3
        : 0;
      const targetAmp = Math.max(10, Math.min(72, energy > 1 ? energy * 0.52 : 14));
      smoothAmp = smoothAmp + (targetAmp - smoothAmp) * 0.08;

      if (!reduced) {
        phase += 0.015;
      }

      const lineCount = 48;
      const centerY = height * 0.52;
      const spread = height * 0.56;

      ctx.save();
      ctx.lineWidth = 1;
      for (let i = 0; i < lineCount; i++) {
        const norm = i / (lineCount - 1) - 0.5;
        const baseY = centerY + norm * spread;
        const freq = 0.0045 + (i % 7) * 0.00055;
        const localPhase = phase + i * 0.22;
        const amp = smoothAmp * (0.45 + 0.55 * (1 - Math.abs(norm) * 1.4));

        ctx.strokeStyle =
          i % 12 === 0 ? 'rgba(86, 207, 225, 0.22)' : 'rgba(242, 239, 233, 0.22)';
        ctx.globalAlpha = 0.16 + 0.1 * (1 - Math.abs(norm) * 2);

        ctx.beginPath();
        const step = Math.max(20, Math.floor(width / 40));
        for (let x = 0; x <= width + step; x += step) {
          const y =
            baseY +
            Math.sin(x * freq + localPhase) * amp +
            Math.cos(x * freq * 0.5 - localPhase * 0.7) * (amp * 0.35);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    };

    const tick = (nowMs: number) => {
      if (!inView) {
        rafId = 0;
        return;
      }
      // 30 FPS ceiling (33.3 ms)
      if (nowMs - lastDrawMs >= 33) {
        lastDrawMs = nowMs;
        drawFrame();
      }
      if (!reduced) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    drawFrame();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          inView = entry.isIntersecting;
          if (inView && !reduced && rafId === 0) {
            rafId = window.requestAnimationFrame(tick);
          } else if (!inView && rafId !== 0) {
            window.cancelAnimationFrame(rafId);
            rafId = 0;
          }
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(section);

    if (!reduced) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reduced, ringBufferRef, sizeRef]);

  const activePulseIdx = latestFrame && !paused ? latestFrame.seq % CHAIN_NODES.length : -1;

  return (
    <section
      id="act-00"
      ref={sectionRef}
      className="relative min-h-screen w-full bg-[#0A0A09] text-[#F2EFE9] flex flex-col justify-between pt-24 pb-12 section-gutters overflow-hidden"
    >
      <div ref={wrapperRef} className="pointer-events-none absolute inset-0 overflow-hidden z-0">
        <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />
      </div>

      <div ref={textRef} className="relative z-10 flex flex-col flex-1 justify-between">
        <div className="hero-reveal mono-index text-[#B5B0A6]">
          <a
            href="https://kritamlabs.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#F2EFE9] hover:underline underline-offset-4 transition-colors"
          >
            KRITHAM LABS
          </a>{' '}
          — HYDERABAD // NEURAL-HAPTIC INTERACTION LAYER
        </div>

        <div className="my-auto py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7">
            <h1
              className="font-display text-[#F2EFE9]"
              style={{
                fontSize: 'clamp(3.2rem, 7.8vw, 7.2rem)',
                lineHeight: 0.95,
                letterSpacing: '-0.02em',
              }}
            >
              <span className="hero-reveal block">Beyond gaze.</span>
              <span className="hero-reveal block italic">Beyond hands.</span>
            </h1>
            <p className="hero-reveal mt-8 max-w-[28rem] text-[15px] md:text-[17px] leading-[1.6] text-[#B5B0A6]">
              A closed-loop neural-haptic operating layer for high-risk industrial environments where
              visual displays fail and milliseconds decide survival.
            </p>
          </div>

          <div className="hero-reveal lg:col-span-5 lg:pl-8 border-t lg:border-t-0 lg:border-l border-[rgba(242,239,233,0.14)] pt-6 lg:pt-0">
            <div className="flex items-center justify-between mono-index text-[#9C988F] mb-4">
              <span>SIGNAL TOPOLOGY</span>
              <DataTag tag={paused ? 'TARGET' : 'LIVE'} />
            </div>

            <div className="divide-y divide-[rgba(242,239,233,0.1)] border-t border-b border-[rgba(242,239,233,0.14)]">
              {CHAIN_NODES.map((node, idx) => {
                const pulsing = !reduced && activePulseIdx === idx;
                return (
                  <div
                    key={node.id}
                    className="py-2.5 flex items-center justify-between gap-4 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-2 h-2 transition-colors ${
                          pulsing ? 'bg-[#56CFE1]' : 'bg-[rgba(242,239,233,0.28)]'
                        }`}
                      />
                      <span
                        className={`mono-index ${
                          pulsing ? 'text-[#F2EFE9]' : 'text-[#B5B0A6]'
                        }`}
                      >
                        {node.label}
                      </span>
                    </div>
                    <span className="mono-index text-[#9C988F] text-right">{node.detail}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="hero-reveal flex flex-col md:flex-row md:items-end justify-between gap-8 pt-6 border-t border-[rgba(242,239,233,0.14)]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 md:gap-10">
            <div className="sm:pr-8 sm:border-r border-[rgba(242,239,233,0.14)]">
              <div className="flex items-center gap-2">
                <span className="mono-index text-[#F2EFE9] text-sm">&lt; 25 ms</span>
                <DataTag tag="TARGET" />
              </div>
              <div className="mono-index text-[#9C988F] mt-1.5">LOOP LATENCY TARGET</div>
            </div>

            <div className="sm:pr-8 sm:border-r border-[rgba(242,239,233,0.14)]">
              <div className="flex items-center gap-2">
                <span className="mono-index text-[#F2EFE9] text-sm">12.56 dB</span>
                <DataTag tag="REF" />
              </div>
              <div className="mono-index text-[#9C988F] mt-1.5">TAPPING ARTIFACT</div>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="mono-index text-[#F2EFE9] text-sm">≥ 92%</span>
                <DataTag tag="TARGET" />
              </div>
              <div className="mono-index text-[#9C988F] mt-1.5">SMR INTENT ACCURACY</div>
            </div>
          </div>

          <div className="flex items-end gap-6 shrink-0">
            <button
              type="button"
              onClick={onSkipToInstrument}
              className="mono-index text-[#F2EFE9] border-b border-[rgba(242,239,233,0.45)] pb-1 hover:border-[#F2EFE9] transition-colors"
            >
              SKIP TO LIVE WAVES ↘
            </button>

            <div className="flex flex-col items-center gap-2">
              <span className="mono-index text-[#B5B0A6]">SCROLL ↓</span>
              <span className="w-[1px] h-12 bg-[rgba(242,239,233,0.5)]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
