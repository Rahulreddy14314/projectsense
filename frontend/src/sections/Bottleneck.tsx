import React, { useEffect, useRef, useState } from 'react';
import { DataTag, MetricTag } from '../instrument/DataTag';

interface BeatDetail {
  id: 'beat-01' | 'beat-02' | 'beat-03';
  label: string;
  title: string;
  tag: string;
  lead: string;
  body: string;
  practice: string;
  figures: Array<{ value: string; caption: string; tag: MetricTag }>;
}

const BEATS: BeatDetail[] = [
  {
    id: 'beat-01',
    label: 'BEAT 01',
    title: 'The Saccade Tax',
    tag: '200–300 MS',
    lead: 'Looking away costs time that hazardous work does not give back.',
    body: 'Visual alerts depend on the eye moving to a screen. A saccade, the rapid eye movement needed to refocus, takes roughly 200–300 ms, and the brain then needs more time to process what it sees. A technician working on a 400 kV busbar who looks down at a handheld device loses that window while the hazard is still moving. In environments with bright glare, dust, or fog, the screen is also harder to read.',
    practice:
      "Project SENSE does not ask the operator to look anywhere. The hazard is delivered as a directional pulse on the waist, so the signal reaches the body at the same moment the hazard is in the operator's field, with no gaze shift.",
    figures: [
      { value: '200–300 ms', caption: 'saccade and refocus delay (general physiology literature)', tag: 'REF' },
      { value: '< 10 ms', caption: 'LRA start time target', tag: 'TARGET' },
      { value: '< 25 ms', caption: 'end-to-end closed-loop target', tag: 'TARGET' },
    ],
  },
  {
    id: 'beat-02',
    label: 'BEAT 02',
    title: 'The Manual Trap',
    tag: 'LEVEL-A / CAB SHOCK',
    lead: 'Controls designed for bare hands fail in gloves, suits, and vibration.',
    body: 'Touchscreens need fingertip sensitivity. Joysticks and buttons need firm, precise grip. In a Level-A hazmat suit, the operator wears triple gloves and a fogging visor. In a subterranean excavator cab, sustained vibration causes control slips and arm fatigue. The interface forces the body to adapt to the machine, when the work needs the body to stay free.',
    practice:
      'Intent is read from the brain (SMR motor-imagery patterns and P300 targets), and status is returned through the skin. Hands can stay on the tool or the primary joystick. The belt, not the screen, confirms each action.',
    figures: [
      { value: '3 layers', caption: 'glove and suit barrier at the hand (typical PPE)', tag: 'REF' },
      { value: '15 g', caption: 'cab vibration the mining case must tolerate', tag: 'TARGET' },
      { value: '≥ 92%', caption: 'SMR intent classification accuracy', tag: 'TARGET' },
    ],
  },
  {
    id: 'beat-03',
    label: 'BEAT 03',
    title: 'The Deterministic Answer',
    tag: 'SMR · P300 · SSSEP',
    lead: 'Three established patterns. No thought reading.',
    body: 'Project SENSE decodes three patterns with published research behind them. SMR is a change in upper-alpha (10–12 Hz) and beta (13–25 Hz) power during motor imagery. P300 is a positive response about 300 ms after a relevant stimulus, used for target selection. SSSEP is a frequency-locked response (17–35 Hz) to a vibrotactile stimulus, used for discrete commands. The system does not infer emotion or read open-ended thoughts. It runs a fixed set of commands with explicit confirmation.',
    practice:
      'Every command has a tactile confirmation. A command that is not confirmed does not execute. The system is designed to fail toward doing nothing.',
    figures: [
      { value: '10–12 / 13–25 Hz', caption: 'SMR bands', tag: 'REF' },
      { value: '~300 ms', caption: 'P300 latency', tag: 'REF' },
      { value: '< 0.1', caption: 'false activations per operational hour', tag: 'TARGET' },
    ],
  },
];

function hashToBeatId(hash: string): BeatDetail['id'] | null {
  if (hash === '#beat-01' || hash === '#beat-02' || hash === '#beat-03') {
    return hash.slice(1) as BeatDetail['id'];
  }
  return null;
}

export const Bottleneck: React.FC = () => {
  const [openBeat, setOpenBeat] = useState<BeatDetail['id'] | null>(() =>
    typeof window !== 'undefined' ? hashToBeatId(window.location.hash) : null,
  );
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const onHashChange = () => {
      const match = hashToBeatId(window.location.hash);
      if (match) {
        setOpenBeat(match);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const progressPct =
    openBeat === 'beat-01' ? 33 : openBeat === 'beat-02' ? 67 : openBeat === 'beat-03' ? 100 : 0;

  const toggleBeat = (id: BeatDetail['id']) => {
    setOpenBeat((prev) => {
      const next = prev === id ? null : id;
      if (next && typeof window !== 'undefined') {
        window.history.replaceState(null, '', `#${next}`);
      } else if (!next && typeof window !== 'undefined' && hashToBeatId(window.location.hash)) {
        window.history.replaceState(null, '', '#act-01');
      }
      return next;
    });
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      buttonRefs.current[(idx + 1) % BEATS.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      buttonRefs.current[(idx - 1 + BEATS.length) % BEATS.length]?.focus();
    }
  };

  return (
    <section
      id="act-01"
      className="bg-[#0A0A09] text-[#F2EFE9] border-t border-[rgba(242,239,233,0.14)] py-32 lg:py-44 section-gutters"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        {/* Left 4 Sticky Columns with full-width hairline */}
        <div className="lg:col-span-4 lg:sticky lg:top-28 space-y-6 pb-8 border-b border-[rgba(242,239,233,0.14)]">
          <div className="mono-index text-[#B5B0A6]">01 / THE INTERFACE BOTTLENECK</div>
          <h2 className="font-display text-4xl md:text-5xl text-[#F2EFE9]">
            The interface bottleneck.
          </h2>
          <div className="w-full h-[2px] bg-[rgba(242,239,233,0.14)] relative overflow-hidden">
            <div
              className="absolute top-0 left-0 h-full bg-[#F2EFE9] transition-[transform] duration-500 origin-left"
              style={{ width: '100%', transform: `scaleX(${progressPct / 100})` }}
            />
          </div>
          <p className="text-[15px] text-[#9C988F] leading-relaxed">
            Select any beat to inspect the physiological, physical, and signal-processing constraints.
          </p>
        </div>

        {/* Right 8 Columns: Accordion Beats */}
        <div className="lg:col-span-8 border-t border-[rgba(242,239,233,0.14)]">
          {BEATS.map((beat, idx) => {
            const isOpen = openBeat === beat.id;
            const panelId = `${beat.id}-panel`;
            return (
              <div
                key={beat.id}
                id={beat.id}
                className="border-b border-[rgba(242,239,233,0.14)]"
              >
                <button
                  ref={(el) => {
                    buttonRefs.current[idx] = el;
                  }}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggleBeat(beat.id)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  className="w-full py-8 text-left flex items-center justify-between gap-6 group"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="mono-index text-[#9C988F]">{beat.label}</div>
                    <h3
                      className={`font-display text-[36px] md:text-[56px] leading-[0.98] transition-colors ${
                        isOpen
                          ? 'text-[#F2EFE9]'
                          : 'text-[#9C988F] group-hover:text-[#F2EFE9]'
                      }`}
                    >
                      {beat.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-6 shrink-0">
                    <span className="mono-index text-[#B5B0A6] hidden sm:inline">
                      {beat.tag}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`font-mono text-2xl text-[#F2EFE9] inline-block transition-transform duration-500 ${
                        isOpen ? 'rotate-45' : 'rotate-0'
                      }`}
                    >
                      +
                    </span>
                  </div>
                </button>

                {/* Grid-rows 0fr -> 1fr CSS accordion */}
                <div
                  id={panelId}
                  data-open={isOpen ? 'true' : 'false'}
                  className="beat-accordion-panel"
                >
                  <div className="beat-accordion-inner">
                    <div className="pb-10 pt-2 space-y-6 border-t border-[rgba(242,239,233,0.08)]">
                      <p className="font-display italic text-[24px] md:text-[28px] leading-[1.2] text-[#F2EFE9] max-w-3xl">
                        &ldquo;{beat.lead}&rdquo;
                      </p>

                      <p className="text-[15px] md:text-[17px] leading-[1.65] text-[#B5B0A6] max-w-3xl">
                        {beat.body}
                      </p>

                      <div className="space-y-2 pt-2">
                        <div className="mono-index text-[#56CFE1]">WHAT THIS MEANS IN PRACTICE</div>
                        <p className="text-[15px] md:text-[16px] leading-[1.6] text-[#F2EFE9] max-w-3xl">
                          {beat.practice}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-[rgba(242,239,233,0.1)]">
                        {beat.figures.map((fig) => (
                          <div key={fig.value} className="space-y-1.5">
                            <div className="flex items-center gap-2">
                              <span className="mono-index text-[#F2EFE9] text-sm">{fig.value}</span>
                              <DataTag tag={fig.tag} />
                            </div>
                            <div className="text-xs text-[#9C988F] leading-snug">
                              {fig.caption}
                            </div>
                          </div>
                        ))}
                      </div>

                      <p className="mono-index text-[#9C988F] pt-3 border-t border-[rgba(242,239,233,0.08)]">
                        Lab figures are published reference values, not this prototype&apos;s test
                        results. Prototype output is in arbitrary units. Not for clinical or
                        safety-critical decisions.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
