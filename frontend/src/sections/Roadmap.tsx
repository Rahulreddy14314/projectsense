import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useReducedMotion } from '../hooks/useLenis';
import { DataTag } from '../instrument/DataTag';

gsap.registerPlugin(ScrollTrigger);

const ROADMAP_PHASES = [
  {
    phase: 'PHASE 1',
    window: 'MONTHS 1–6',
    title: 'Prototype & MAC Validation',
    detail:
      'Complete ESP32 + AD8232 alpha streaming, validate 64-tap NLMS + Hampel 3.0 MAD artifact suppression against motion benchmarks, and bench-test 1 kHz DRL ESI mismatch tracking.',
  },
  {
    phase: 'PHASE 2',
    window: 'MONTHS 7–12',
    title: 'Industrial Pilots & Regulatory Prep',
    detail:
      'Transition to ADS129x 24-bit front-end + STM32F4 + 8-node DRV2605L LRA belt, run shadowed de-energized substation and cab pilots, and initiate IEC 60601-1 compliance test planning.',
  },
  {
    phase: 'PHASE 3',
    window: 'MONTHS 13–24',
    title: 'Entry Field Deployment',
    detail:
      'Deploy initial safety belt systems across high-voltage utility and subterranean mining partners with edge-local privacy diagnostics.',
  },
  {
    phase: 'PHASE 4',
    window: 'MONTHS 25–36',
    title: 'Platform & Multi-Domain Scale',
    detail:
      'Extend deterministic SMR / P300 / SSSEP modules to petrochemical valve actuation and warehouse AMR coordination fleets.',
  },
];

export const Roadmap: React.FC = () => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activePhase, setActivePhase] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || reduced) return;

    const ctx = gsap.context(() => {
      const nodes = gsap.utils.toArray<HTMLElement>('.roadmap-stagger');
      if (nodes.length > 0) {
        gsap.fromTo(
          nodes,
          { y: 16, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.7,
            stagger: 0.06,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: el,
              start: 'top 82%',
              once: true,
            },
          },
        );
      }
    }, el);

    return () => ctx.revert();
  }, [reduced]);

  return (
    <section
      id="act-06"
      ref={sectionRef}
      className="bg-[#0A0A09] text-[#F2EFE9] border-t border-[rgba(242,239,233,0.14)] py-28 lg:py-36 section-gutters"
    >
      <div className="mb-14">
        <div className="mono-index text-[#9C988F] mb-4">06 / EXECUTION ROADMAP</div>
        <h2
          className="font-display text-[#F2EFE9] max-w-4xl"
          style={{
            fontSize: 'clamp(2.5rem, 5.5vw, 4.75rem)',
            lineHeight: 0.96,
            letterSpacing: '-0.02em',
          }}
        >
          Phased validation. <span className="italic">From bench to field.</span>
        </h2>
      </div>

      <div>
        <div className="flex items-center justify-between mb-6">
          <span className="mono-index text-[#B5B0A6]">36-MONTH HARDWARE &amp; VALIDATION TIMELINE</span>
          <DataTag tag="TARGET" />
        </div>

        <div className="relative border-t border-[rgba(242,239,233,0.2)] pt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {ROADMAP_PHASES.map((p, idx) => {
            const active = activePhase === idx;
            return (
              <button
                key={p.phase}
                type="button"
                onClick={() => setActivePhase(idx)}
                className="roadmap-stagger relative text-left group pt-2"
              >
                <span
                  className={`absolute -top-[30px] left-0 w-3 h-3 border transition-colors ${
                    active
                      ? 'bg-[#F2EFE9] border-[#F2EFE9]'
                      : 'bg-[#0A0A09] border-[rgba(242,239,233,0.4)] group-hover:border-[#F2EFE9]'
                  }`}
                />
                <div className="mono-index text-[#9C988F]">
                  {p.phase} · {p.window}
                </div>
                <div
                  className={`font-display text-2xl mt-2 transition-colors ${
                    active ? 'text-[#F2EFE9]' : 'text-[#B5B0A6] group-hover:text-[#F2EFE9]'
                  }`}
                >
                  {p.title}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-8 border-t border-b border-[rgba(242,239,233,0.14)] py-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="mono-index text-[#56CFE1] mb-2">
              {ROADMAP_PHASES[activePhase].phase} — {ROADMAP_PHASES[activePhase].window}
            </div>
            <p className="text-[15px] md:text-[17px] text-[#F2EFE9] max-w-3xl leading-[1.6]">
              {ROADMAP_PHASES[activePhase].detail}
            </p>
          </div>
          <DataTag tag="TARGET" />
        </div>
      </div>
    </section>
  );
};
