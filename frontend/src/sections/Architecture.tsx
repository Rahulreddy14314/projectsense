import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useReducedMotion } from '../hooks/useLenis';
import { DataTag } from '../instrument/DataTag';

gsap.registerPlugin(ScrollTrigger);

interface VolumeSpec {
  id: string;
  index: string;
  title: string;
  summary: string;
}

const VOLUMES: VolumeSpec[] = [
  {
    id: 'acquisition',
    index: '01',
    title: 'Acquisition',
    summary:
      'Forehead Fp1 reference, dry in-ear ELE electrode, and midline Fpz DRL node capture 10–100 µV potentials with a CMRR > 110 dB instrumentation target.',
  },
  {
    id: 'cancellation',
    index: '02',
    title: 'Cancellation',
    summary:
      'Parallel 0.5–40 Hz EEG and 900–1200 Hz ESI paths drive I/Q demodulation, 10 Hz low-pass filtering, 64-tap NLMS (μ0 = 0.06, 1×–15×, freeze > 80 mV), and Hampel 3.0 MAD.',
  },
  {
    id: 'actuation',
    index: '03',
    title: 'Actuation',
    summary:
      'BLE 5.2 streams closed-loop cues to eight 175 Hz LRA actuators around the waist (<10 ms rise time target) instead of slow ERM motors (~35 ms spin-up).',
  },
];

export const Architecture: React.FC = () => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeVol, setActiveVol] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || reduced) return;

    const ctx = gsap.context(() => {
      const triggers = gsap.utils.toArray<HTMLElement>('.arch-scroll-trigger');
      triggers.forEach((node, idx) => {
        ScrollTrigger.create({
          trigger: node,
          start: 'top 55%',
          end: 'bottom 55%',
          onEnter: () => setActiveVol(idx),
          onEnterBack: () => setActiveVol(idx),
        });
      });
    }, el);

    return () => ctx.revert();
  }, [reduced]);

  return (
    <section
      id="act-02"
      ref={sectionRef}
      className="bg-[#F2EFE9] text-[#121210] py-32 lg:py-44 section-gutters border-t border-[rgba(18,18,16,0.16)]"
    >
      {/* Header aligned to left section margin */}
      <div className="mb-16 lg:mb-24">
        <div className="mono-index text-[#4A4742] mb-4">02 / THE ARCHITECTURE</div>
        <h2
          className="font-display text-[#121210] max-w-4xl"
          style={{
            fontSize: 'clamp(2.6rem, 6vw, 5.25rem)',
            lineHeight: 0.96,
            letterSpacing: '-0.02em',
          }}
        >
          Three engineered layers. <span className="italic">One closed loop.</span>
        </h2>
      </div>

      {/* Sticky Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        {/* Left: 3 Numbered Index Rows */}
        <div className="lg:col-span-5 border-t border-[rgba(18,18,16,0.16)]">
          {VOLUMES.map((vol, idx) => {
            const active = activeVol === idx;
            return (
              <div
                key={vol.id}
                className="arch-scroll-trigger border-b border-[rgba(18,18,16,0.16)] py-8"
              >
                <button
                  type="button"
                  onClick={() => setActiveVol(idx)}
                  className="w-full text-left group"
                >
                  <div className="flex items-center gap-4 mb-3">
                    <span className="mono-index text-[#4A4742]">{vol.index}</span>
                    <span
                      className={`h-[1px] bg-[#121210] transition-all duration-500 ${
                        active ? 'w-12' : 'w-4 opacity-40 group-hover:w-8'
                      }`}
                    />
                    <span className="font-display text-3xl md:text-4xl text-[#121210]">
                      {vol.title}
                    </span>
                  </div>
                  <p
                    className={`text-[15px] leading-[1.6] transition-opacity duration-300 ${
                      active ? 'text-[#121210]' : 'text-[#4A4742]'
                    }`}
                  >
                    {vol.summary}
                  </p>
                </button>
              </div>
            );
          })}
        </div>

        {/* Right: Sticky Monochrome Architectural Elevation */}
        <div className="lg:col-span-7 lg:sticky lg:top-24 border-t border-b border-[rgba(18,18,16,0.16)] py-8">
          <div className="flex flex-wrap items-center justify-between gap-2 mono-index text-[#4A4742] mb-6">
            <span>ELEVATION // LAYER {VOLUMES[activeVol].index}</span>
            <span className="inline-flex items-center gap-2">
              {VOLUMES[activeVol].title.toUpperCase()}
              <DataTag tag={activeVol === 1 ? 'REF' : 'TARGET'} onLight />
            </span>
          </div>

          <div className="w-full overflow-hidden">
            {activeVol === 0 && <DiagramAcquisition />}
            {activeVol === 1 && <DiagramCancellation />}
            {activeVol === 2 && <DiagramActuation />}
          </div>
        </div>
      </div>
    </section>
  );
};

const DiagramAcquisition: React.FC = () => (
  <svg
    viewBox="0 0 700 360"
    className="w-full h-auto block stroke-[#121210] fill-none"
    role="img"
    aria-label="Acquisition schematic: Fp1 reference, Fpz DRL, in-ear ELE, ADS129x production and AD8232 prototype"
  >
    {/* Head Profile Elevation inside padded bounds (x: 40..660) */}
    <path
      d="M 110 290 L 110 205 C 110 112, 165 60, 245 60 C 318 60, 360 105, 360 172 C 360 202, 348 224, 336 240 L 346 258 L 324 268 L 324 295"
      strokeWidth="1.25"
    />

    {/* Fpz DRL Node (Forehead Midline) */}
    <circle cx="332" cy="112" r="8" strokeWidth="1.25" strokeDasharray="2 2" />
    <line x1="340" y1="112" x2="415" y2="112" strokeWidth="1" strokeDasharray="3 3" />
    <text x="275" y="48" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      Fp1 REF · Fpz DRL
    </text>

    {/* Fp1 Forehead Reference */}
    <rect x="304" y="84" width="12" height="12" strokeWidth="1.25" />
    <polyline points="316,90 415,90" strokeWidth="1" />

    {/* In-Ear ELE Electrode */}
    <circle cx="222" cy="186" r="14" strokeWidth="1.25" />
    <circle cx="222" cy="186" r="4" fill="#121210" />
    <polyline points="236,186 385,186 385,146 415,146" strokeWidth="1" />
    <text x="34" y="190" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      IN-EAR ELE
    </text>

    {/* Instrumentation & ADC Spec Box (strictly inside x=415..676) */}
    <rect x="415" y="64" width="260" height="196" strokeWidth="1.25" />
    <text x="430" y="90" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      10–100 µV · CMRR &gt; 110 dB [TARGET]
    </text>
    <line x1="415" y1="106" x2="675" y2="106" strokeWidth="0.9" strokeOpacity="0.25" />
    <text x="430" y="132" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      PROD: ADS129x · 24-bit · 500 SPS
    </text>
    <text x="430" y="160" fill="#4A4742" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      PROTO: AD8232 + ESP32
    </text>
    <text x="430" y="182" fill="#4A4742" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      12-bit SAR · 256 Hz
    </text>
    <line x1="415" y1="202" x2="675" y2="202" strokeWidth="0.9" strokeOpacity="0.25" />
    <text x="430" y="226" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      DRL &lt; 10 µA SINGLE FAULT
    </text>
    <text x="430" y="246" fill="#4A4742" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      DESIGN TARGET [TARGET]
    </text>
  </svg>
);

const DiagramCancellation: React.FC = () => (
  <svg
    viewBox="0 0 700 360"
    className="w-full h-auto block stroke-[#121210] fill-none"
    role="img"
    aria-label="Cancellation schematic: INA to 0.5-40 Hz EEG and 900-1200 Hz ESI carrier to I/Q demod, 10 Hz LPF, 64-tap NLMS, Hampel 3.0 MAD, BLE 5.2, LRA belt"
  >
    {/* INA Input */}
    <rect x="20" y="90" width="110" height="60" strokeWidth="1.25" />
    <text x="75" y="114" textAnchor="middle" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      INA
    </text>
    <text x="75" y="134" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      CMRR&gt;110dB
    </text>

    {/* Branch split */}
    <polyline points="130,120 156,120 156,64 176,64" strokeWidth="1.1" />
    <polyline points="156,120 156,178 176,178" strokeWidth="1.1" />

    {/* Upper Path: 0.5-40 Hz EEG */}
    <rect x="176" y="38" width="160" height="52" strokeWidth="1.25" />
    <text x="256" y="60" textAnchor="middle" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      0.5–40 Hz BPF
    </text>
    <text x="256" y="78" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      EEG PATH
    </text>
    <polyline points="336,64 420,64 420,104" strokeWidth="1.1" />

    {/* Lower Path: 900-1200 Hz ESI -> I/Q Demod -> 10 Hz LPF */}
    <rect x="176" y="152" width="128" height="52" strokeWidth="1.25" />
    <text x="240" y="174" textAnchor="middle" fill="#121210" stroke="none" fontSize="11.5" fontFamily="JetBrains Mono">
      900–1200 Hz
    </text>
    <text x="240" y="192" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      ESI CARRIER
    </text>

    <line x1="304" y1="178" x2="322" y2="178" strokeWidth="1.1" />
    <rect x="322" y="152" width="108" height="52" strokeWidth="1.25" />
    <text x="376" y="174" textAnchor="middle" fill="#121210" stroke="none" fontSize="11.5" fontFamily="JetBrains Mono">
      I/Q DEMOD
    </text>
    <text x="376" y="192" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      → 10 Hz LPF
    </text>

    {/* 64-Tap NLMS */}
    <line x1="430" y1="178" x2="452" y2="178" strokeWidth="1.1" />
    <rect x="452" y="48" width="112" height="156" strokeWidth="1.25" />
    <text x="508" y="88" textAnchor="middle" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      64-TAP
    </text>
    <text x="508" y="108" textAnchor="middle" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      NLMS
    </text>
    <text x="508" y="132" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11.5" fontFamily="JetBrains Mono">
      μ0 = 0.06
    </text>
    <text x="508" y="156" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      1×–15×
    </text>
    <text x="508" y="176" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      FREEZE &gt;80mV
    </text>

    {/* Hampel -> BLE 5.2 -> LRA Belt */}
    <line x1="564" y1="126" x2="584" y2="126" strokeWidth="1.1" />
    <rect x="584" y="48" width="96" height="58" strokeWidth="1.25" />
    <text x="632" y="72" textAnchor="middle" fill="#121210" stroke="none" fontSize="11.5" fontFamily="JetBrains Mono">
      HAMPEL
    </text>
    <text x="632" y="92" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      3.0 MAD · 0.5s
    </text>

    <line x1="632" y1="106" x2="632" y2="124" strokeWidth="1.1" />
    <rect x="584" y="124" width="96" height="80" strokeWidth="1.25" />
    <text x="632" y="154" textAnchor="middle" fill="#121210" stroke="none" fontSize="11.5" fontFamily="JetBrains Mono">
      BLE 5.2
    </text>
    <text x="632" y="174" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      LRA BELT
    </text>
    <text x="632" y="192" textAnchor="middle" fill="#4A4742" stroke="none" fontSize="11" fontFamily="JetBrains Mono">
      &lt;10 ms
    </text>

    {/* NLMS Scale Ladder & Lab Reference Callouts inside SVG */}
    <line x1="20" y1="238" x2="680" y2="238" strokeWidth="0.9" strokeOpacity="0.25" />
    <text x="20" y="264" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      NLMS LADDER (0.004–0.080 V): 1× ≤4 mV · 2× &gt;4 · 3× &gt;8 · 10× &gt;10 · 15× &gt;40 · FREEZE &gt;80 mV
    </text>
    <text x="20" y="294" fill="#4A4742" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      BENCHMARKS [REF]: TAPPING 12.56 dB (92.8%) · JAW 9.03 dB (86.4%) · NOD 6.52 dB (77.6%)
    </text>
  </svg>
);

const DiagramActuation: React.FC = () => (
  <svg
    viewBox="0 0 700 340"
    className="w-full h-auto block stroke-[#121210] fill-none"
    role="img"
    aria-label="Actuation schematic: 8-node waist LRA belt versus ERM latency comparison"
  >
    <circle cx="195" cy="170" r="106" strokeWidth="1" strokeDasharray="2 4" />
    <circle cx="195" cy="170" r="82" strokeWidth="1.25" />
    <ellipse cx="195" cy="170" rx="40" ry="26" strokeWidth="1" />

    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      const x = 195 + Math.cos(rad) * 82;
      const y = 170 + Math.sin(rad) * 82;
      return (
        <g key={deg}>
          <circle cx={x} cy={y} r="12" fill="#F2EFE9" stroke="#121210" strokeWidth="1.25" />
          <text
            x={x}
            y={y + 4}
            textAnchor="middle"
            fill="#121210"
            stroke="none"
            fontSize="10"
            fontFamily="JetBrains Mono"
          >
            N{idx}
          </text>
        </g>
      );
    })}

    <rect x="358" y="64" width="316" height="212" strokeWidth="1.25" />
    <text x="378" y="96" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      LRA VS. ERM ACTUATION [TARGET]
    </text>
    <line x1="358" y1="112" x2="674" y2="112" strokeWidth="0.9" strokeOpacity="0.25" />
    <text x="378" y="142" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      BETA LRA: ~6.5 ms RISE TIME
    </text>
    <text x="378" y="166" fill="#4A4742" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      175 Hz RESONANT · TI DRV2605L
    </text>
    <line x1="378" y1="186" x2="654" y2="186" strokeWidth="0.9" strokeOpacity="0.2" />
    <text x="378" y="216" fill="#4A4742" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      ALPHA ERM: ~35 ms SPIN-UP
    </text>
    <text x="378" y="242" fill="#121210" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
      CLOSED-LOOP TARGET &lt; 25 ms
    </text>
  </svg>
);
