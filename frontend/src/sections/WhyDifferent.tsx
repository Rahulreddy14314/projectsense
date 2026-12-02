import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useReducedMotion } from '../hooks/useLenis';
import { DataTag } from '../instrument/DataTag';

gsap.registerPlugin(ScrollTrigger);

const HAPTICS_VS_EEG_ROWS = [
  {
    scenario: 'Routine Forklift Navigation',
    hapticsOnly: 'Sufficient',
    eegHaptics: 'Optional enhancement',
    verdict: 'Sufficient',
  },
  {
    scenario: 'Standard Conveyor Maintenance',
    hapticsOnly: 'Sufficient',
    eegHaptics: 'Optional fatigue monitoring',
    verdict: 'Sufficient',
  },
  {
    scenario: 'High-Voltage Grid Maintenance',
    hapticsOnly: 'Insufficient (no hands-free breaker intent)',
    eegHaptics: 'Mandatory (directional hazard + SMR confirmation)',
    verdict: 'Mandatory',
  },
  {
    scenario: 'Heavy Mining Excavator',
    hapticsOnly: 'Insufficient (reactive only, misses micro-sleep drift)',
    eegHaptics: 'Mandatory (pre-fatigue drift + ascending burst)',
    verdict: 'Mandatory',
  },
  {
    scenario: 'Toxic Chemical Valve Actuation',
    hapticsOnly: 'Insufficient (no gloves-on sequencing confirmation)',
    eegHaptics: 'Mandatory (SMR sequencing + bilateral seal pulse)',
    verdict: 'Mandatory',
  },
];

export const WhyDifferent: React.FC = () => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || reduced) return;

    const ctx = gsap.context(() => {
      const rows = gsap.utils.toArray<HTMLElement>('.diff-row-stagger');
      if (rows.length > 0) {
        gsap.fromTo(
          rows,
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
      id="act-04"
      ref={sectionRef}
      className="bg-[#0A0A09] text-[#F2EFE9] border-t border-[rgba(242,239,233,0.14)] py-28 lg:py-36 section-gutters"
    >
      <div className="mb-14">
        <div className="mono-index text-[#9C988F] mb-4">04 / WHY IT IS DIFFERENT</div>
        <h2
          className="font-display text-[#F2EFE9] max-w-4xl"
          style={{
            fontSize: 'clamp(2.5rem, 5.5vw, 4.75rem)',
            lineHeight: 0.96,
            letterSpacing: '-0.02em',
          }}
        >
          Why a belt alone <span className="italic">is not enough.</span>
        </h2>
      </div>

      {/* Haptics-only vs EEG+haptics */}
      <div className="mb-16">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h3 className="mono-index text-[#B5B0A6]">WHY A BELT ALONE IS NOT ENOUGH</h3>
          <DataTag tag="TARGET" />
        </div>

        <div className="overflow-x-auto border-t border-[rgba(242,239,233,0.14)]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[rgba(242,239,233,0.14)] mono-index text-[#9C988F]">
                <th className="py-3 pr-6">SCENARIO</th>
                <th className="py-3 pr-6">HAPTICS-ONLY BELT</th>
                <th className="py-3 pr-6">EEG + HAPTICS (SENSE)</th>
                <th className="py-3">VERDICT</th>
              </tr>
            </thead>
            <tbody>
              {HAPTICS_VS_EEG_ROWS.map((row) => (
                <tr
                  key={row.scenario}
                  tabIndex={0}
                  className="diff-row-stagger border-b border-[rgba(242,239,233,0.1)] text-[15px] hover:bg-[#111110]/70 transition-colors"
                >
                  <td className="py-3.5 pr-6 text-[#F2EFE9]">{row.scenario}</td>
                  <td className="py-3.5 pr-6 text-[#B5B0A6]">{row.hapticsOnly}</td>
                  <td className="py-3.5 pr-6 text-[#B5B0A6]">{row.eegHaptics}</td>
                  <td
                    className={`py-3.5 font-mono text-xs uppercase tracking-[0.12em] ${
                      row.verdict === 'Mandatory' ? 'text-[#56CFE1]' : 'text-[#9C988F]'
                    }`}
                  >
                    {row.verdict}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Haptic-First Pivot renamed: If the signal is too noisy */}
      <div className="border-t border-b border-[rgba(242,239,233,0.14)] py-8">
        <div className="flex items-center justify-between mb-6">
          <span className="mono-index text-[#B5B0A6]">IF THE SIGNAL IS TOO NOISY</span>
          <DataTag tag="TARGET" />
        </div>

        <svg
          viewBox="0 0 880 180"
          className="w-full h-auto block stroke-[#F2EFE9] fill-none"
          role="img"
          aria-label="Fallback architecture when bio-signal noise is extreme"
        >
          <rect x="16" y="56" width="210" height="68" stroke="rgba(242,239,233,0.35)" />
          <text x="121" y="84" textAnchor="middle" fill="#F2EFE9" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            EXTREME BIO-SIGNAL NOISE
          </text>
          <text x="121" y="106" textAnchor="middle" fill="#9C988F" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            HIGH EMI / CAB SHOCK
          </text>

          <line x1="226" y1="90" x2="280" y2="90" stroke="rgba(242,239,233,0.5)" />

          <rect x="280" y="56" width="210" height="68" stroke="#E85D2A" />
          <text x="385" y="84" textAnchor="middle" fill="#F2EFE9" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            HAPTIC-FIRST PIVOT
          </text>
          <text x="385" y="106" textAnchor="middle" fill="#E85D2A" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            DECOUPLE EEG DECODING
          </text>

          <polyline points="490,90 540,90 540,42 580,42" stroke="rgba(242,239,233,0.5)" />
          <polyline points="540,90 540,138 580,138" stroke="rgba(242,239,233,0.5)" />

          <rect x="580" y="12" width="284" height="60" stroke="#56CFE1" />
          <text x="722" y="37" textAnchor="middle" fill="#F2EFE9" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            STANDALONE 8-NODE BELT
          </text>
          <text x="722" y="57" textAnchor="middle" fill="#56CFE1" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            PROXIMITY &amp; HAZARD GUIDANCE
          </text>

          <rect x="580" y="108" width="284" height="60" stroke="rgba(242,239,233,0.3)" strokeDasharray="4 4" />
          <text x="722" y="133" textAnchor="middle" fill="#F2EFE9" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            CONTINUED AFE / ESI R&amp;D
          </text>
          <text x="722" y="153" textAnchor="middle" fill="#9C988F" stroke="none" fontSize="12" fontFamily="JetBrains Mono">
            BENCH FILTER REFINEMENT
          </text>
        </svg>
      </div>
    </section>
  );
};
