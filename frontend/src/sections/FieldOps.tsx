import React, { useRef, useState } from 'react';
import { useSense } from '../context/SenseContext';
import { INDUSTRIAL_SCENARIOS, IndustrialScenario } from '../data/scenarios';
import { DataTag } from '../instrument/DataTag';

const RADAR_LABELS = [0, 45, 90, 135, 180, 225, 270, 315];

export const FieldOps: React.FC = () => {
  const { config, updateConfig, triggerHapticPattern, estopActive } = useSense();
  const activeScenario =
    INDUSTRIAL_SCENARIOS.find((s) => s.id === config.scenarioId) ?? INDUSTRIAL_SCENARIOS[0];

  const [expandedId, setExpandedId] = useState<string>(config.scenarioId);
  const [angleDeg, setAngleDeg] = useState<number>(activeScenario.defaultHazardAngle);
  const [dragging, setDragging] = useState(false);
  const radarRef = useRef<SVGSVGElement | null>(null);

  const selectScenario = (sc: IndustrialScenario) => {
    setExpandedId(sc.id);
    setAngleDeg(sc.defaultHazardAngle);
    void updateConfig({
      scenarioId: sc.id,
      paradigm: sc.paradigm,
      betaThreshold: sc.recommendedBetaThreshold,
      fatigueThreshold: sc.recommendedFatigueThreshold,
    });
  };

  const computeAngle = (clientX: number, clientY: number): number | null => {
    const svg = radarRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const deg = (Math.atan2(clientX - cx, -(clientY - cy)) * 180) / Math.PI;
    return Math.round(((deg % 360) + 360) % 360);
  };

  const fireVector = (deg: number) => {
    void triggerHapticPattern('DIRECTIONAL_HAZARD', deg);
  };

  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const tx = 210 + Math.cos(rad) * 136;
  const ty = 210 + Math.sin(rad) * 136;

  return (
    <section
      id="act-05"
      className="bg-[#0A0A09] text-[#F2EFE9] border-t border-[rgba(242,239,233,0.14)] py-32 lg:py-40 section-gutters"
    >
      <div className="mb-16">
        <div className="mono-index text-[#9C988F] mb-4">05 / INDUSTRIAL HORIZONS</div>
        <h2
          className="font-display text-[#F2EFE9] max-w-4xl"
          style={{
            fontSize: 'clamp(2.5rem, 5.5vw, 4.75rem)',
            lineHeight: 0.96,
            letterSpacing: '-0.02em',
          }}
        >
          Engineered for environments <span className="italic">displays cannot survive.</span>
        </h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        <div className="lg:col-span-7 border-t border-[rgba(242,239,233,0.14)]">
          {INDUSTRIAL_SCENARIOS.map((sc, idx) => {
            const num = `0${idx + 1}`;
            const isSelected = config.scenarioId === sc.id;
            const isExpanded = expandedId === sc.id;
            return (
              <div
                key={sc.id}
                className="border-b border-[rgba(242,239,233,0.14)] py-6"
              >
                <button
                  type="button"
                  onClick={() => selectScenario(sc)}
                  className="w-full text-left flex items-baseline justify-between gap-4 group"
                >
                  <div className="flex items-baseline gap-4">
                    <span className="mono-index text-[#9C988F]">{num}</span>
                    <span
                      className={`font-display text-2xl md:text-3xl transition-colors ${
                        isSelected
                          ? 'text-[#F2EFE9]'
                          : 'text-[#B5B0A6] group-hover:text-[#F2EFE9]'
                      }`}
                    >
                      {sc.title}
                    </span>
                  </div>
                  <span className="mono-index text-[#9C988F] shrink-0">
                    {isSelected ? 'ACTIVE' : sc.paradigm}
                  </span>
                </button>

                {isExpanded && (
                  <div className="mt-4 pl-8 space-y-3">
                    <p className="text-[15px] leading-[1.6] text-[#B5B0A6] max-w-2xl">
                      {sc.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mono-index text-[#F2EFE9]">
                      <span>{sc.projectedBenefit}</span>
                      <DataTag tag="MODELED" />
                    </div>
                    <div className="text-sm font-mono text-[#9C988F] leading-relaxed">
                      VALIDATION PROTOCOL: {sc.validationProtocol}
                    </div>
                    <div className="flex flex-wrap gap-6 mono-index text-[#9C988F]">
                      <span>PROTOCOL: {sc.hapticProtocol}</span>
                      <span>EMI: {sc.emiRiskLevel}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <div className="pt-8 grid grid-cols-1 sm:grid-cols-2 gap-8">
            <div className="pb-4 border-b border-[rgba(242,239,233,0.14)]">
              <div className="flex items-center justify-between gap-4 mb-2">
                <span className="mono-index text-[#F2EFE9]">HAPTIC-FIRST PIVOT</span>
                <button
                  type="button"
                  aria-label="Toggle Haptic-First Contingency Pivot"
                  onClick={() =>
                    void updateConfig({ hapticFirstPivot: !config.hapticFirstPivot })
                  }
                  className={`mono-index px-2.5 py-1 rounded-[2px] border transition-colors ${
                    config.hapticFirstPivot
                      ? 'border-[#E85D2A] text-[#E85D2A]'
                      : 'border-[rgba(242,239,233,0.22)] text-[#B5B0A6]'
                  }`}
                >
                  {config.hapticFirstPivot ? 'ENGAGED' : 'OFF'}
                </button>
              </div>
              <p className="text-sm text-[#9C988F] leading-relaxed">
                Bypasses EEG decoding cleanly under extreme EMI; belt runs from external hazard
                telemetry alone.
              </p>
            </div>

            <div className="pb-4 border-b border-[rgba(242,239,233,0.14)]">
              <div className="flex items-center justify-between gap-4 mb-2">
                <span className="mono-index text-[#F2EFE9]">EDGE-LOCAL PRIVACY</span>
                <button
                  type="button"
                  aria-label="Toggle Edge-Local Privacy Mode"
                  onClick={() =>
                    void updateConfig({ privacyEnterpriseMode: !config.privacyEnterpriseMode })
                  }
                  className={`mono-index px-2.5 py-1 rounded-[2px] border transition-colors ${
                    config.privacyEnterpriseMode
                      ? 'border-[#56CFE1] text-[#56CFE1]'
                      : 'border-[rgba(242,239,233,0.22)] text-[#B5B0A6]'
                  }`}
                >
                  {config.privacyEnterpriseMode ? 'PRIVATE' : 'DIAGNOSTIC'}
                </button>
              </div>
              <p className="text-sm text-[#9C988F] leading-relaxed">
                Retains raw bio-signals locally on edge hardware and streams aggregated safety
                indices only.
              </p>
            </div>
          </div>
        </div>

        {/* >= 420px Interactive 360° Hazard Radar */}
        <div className="lg:col-span-5 border-t border-b border-[rgba(242,239,233,0.14)] py-6 flex flex-col items-center">
          <div className="w-full flex items-center justify-between mono-index mb-4">
            <span className="text-[#B5B0A6]">360° HAZARD RADAR</span>
            <span className="text-[#E85D2A]">VECTOR {angleDeg}°</span>
          </div>

          <div className="w-full flex justify-center py-2 overflow-x-auto">
            <svg
              ref={radarRef}
              viewBox="0 0 420 420"
              tabIndex={0}
              role="slider"
              aria-label="Threat vector angle in degrees"
              aria-valuemin={0}
              aria-valuemax={359}
              aria-valuenow={angleDeg}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const next = (angleDeg + 15) % 360;
                  setAngleDeg(next);
                  fireVector(next);
                } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  const next = (angleDeg + 345) % 360;
                  setAngleDeg(next);
                  fireVector(next);
                }
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragging(true);
                const deg = computeAngle(e.clientX, e.clientY);
                if (deg !== null) {
                  setAngleDeg(deg);
                }
              }}
              onPointerMove={(e) => {
                if (!dragging) return;
                const deg = computeAngle(e.clientX, e.clientY);
                if (deg !== null) {
                  setAngleDeg(deg);
                }
              }}
              onPointerUp={(e) => {
                if (!dragging) return;
                setDragging(false);
                const deg = computeAngle(e.clientX, e.clientY);
                const finalAngle = deg !== null ? deg : angleDeg;
                setAngleDeg(finalAngle);
                fireVector(finalAngle);
              }}
              onPointerCancel={() => setDragging(false)}
              className="w-full max-w-[420px] min-w-[300px] lg:w-[420px] lg:h-[420px] h-auto cursor-crosshair touch-none select-none"
            >
              {[56, 110, 162].map((r) => (
                <circle
                  key={r}
                  cx="210"
                  cy="210"
                  r={r}
                  fill="none"
                  stroke="rgba(242,239,233,0.16)"
                  strokeDasharray={r === 110 ? '3 5' : undefined}
                />
              ))}

              {RADAR_LABELS.map((deg) => {
                const r = ((deg - 90) * Math.PI) / 180;
                const x2 = 210 + Math.cos(r) * 162;
                const y2 = 210 + Math.sin(r) * 162;
                const lx = 210 + Math.cos(r) * 188;
                const ly = 210 + Math.sin(r) * 188;
                return (
                  <g key={deg}>
                    <line
                      x1="210"
                      y1="210"
                      x2={x2}
                      y2={y2}
                      stroke="rgba(242,239,233,0.1)"
                      strokeWidth="1"
                    />
                    <text
                      x={lx}
                      y={ly + 4}
                      textAnchor="middle"
                      fill="#B5B0A6"
                      fontSize="12"
                      fontFamily="JetBrains Mono"
                    >
                      {deg}°
                    </text>
                  </g>
                );
              })}

              <line x1="210" y1="210" x2={tx} y2={ty} stroke="#E85D2A" strokeWidth="2" />
              <circle cx={tx} cy={ty} r="10" fill="#E85D2A" />
              <circle cx="210" cy="210" r="8" fill="#0A0A09" stroke="#F2EFE9" strokeWidth="1.5" />
            </svg>
          </div>

          <div className="w-full mt-4 flex items-center justify-between gap-4 mono-index">
            <span className="text-[#9C988F]">DRAG &amp; RELEASE TO FIRE BELT</span>
            <button
              type="button"
              disabled={estopActive}
              onClick={() => fireVector(angleDeg)}
              className="px-3 py-1.5 rounded-[2px] border border-[rgba(242,239,233,0.25)] text-[#F2EFE9] hover:border-[#E85D2A] disabled:opacity-35"
            >
              PULSE {angleDeg}°
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
