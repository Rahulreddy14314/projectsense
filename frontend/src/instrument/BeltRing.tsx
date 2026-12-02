import React, { useState } from 'react';
import { useSense } from '../context/SenseContext';
import { HapticNodeState } from '../types/sense';

const DEFAULT_NODES: HapticNodeState[] = [
  { zone: 0, label: 'Front', angleDeg: 0, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 1, label: 'Front-Right', angleDeg: 45, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 2, label: 'Right', angleDeg: 90, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 3, label: 'Back-Right', angleDeg: 135, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 4, label: 'Back', angleDeg: 180, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 5, label: 'Back-Left', angleDeg: 225, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 6, label: 'Left', angleDeg: 270, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
  { zone: 7, label: 'Front-Left', angleDeg: 315, active: false, intensity: 0, freqHz: 175, lastTriggeredAt: 0 },
];

export const BeltRing: React.FC = () => {
  const { latestFrame, estopActive, triggerHapticNode, triggerHapticPattern } = useSense();
  const [hoveredZone, setHoveredZone] = useState<number | null>(null);

  const nodes = latestFrame?.hapticNodes ?? DEFAULT_NODES;
  const esp32D2 = Boolean(latestFrame?.esp32D2 && !estopActive);
  const esp32D25 = Boolean(latestFrame?.esp32D25 && !estopActive);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="mono-index text-[#9C988F]">02 / SPATIAL BELT</span>
        <span className="mono-index text-[#B5B0A6]">
          {estopActive
            ? 'LOCKED'
            : hoveredZone !== null
              ? `N${hoveredZone} · ${nodes[hoveredZone].angleDeg}°`
              : '8-NODE LRA'}
        </span>
      </div>

      <div className="flex items-center justify-center py-1">
        <svg viewBox="0 0 240 200" className="w-full max-w-[235px] h-auto select-none">
          <circle
            cx="120"
            cy="100"
            r="78"
            fill="none"
            stroke="rgba(242,239,233,0.12)"
            strokeDasharray="2 4"
          />
          <circle
            cx="120"
            cy="100"
            r="64"
            fill="none"
            stroke="rgba(242,239,233,0.3)"
            strokeWidth="1"
          />

          <ellipse
            cx="120"
            cy="100"
            rx="32"
            ry="20"
            fill="none"
            stroke="rgba(242,239,233,0.24)"
            strokeWidth="1"
          />
          <circle
            cx="120"
            cy="94"
            r="9"
            fill="#0A0A09"
            stroke="rgba(242,239,233,0.38)"
            strokeWidth="1"
          />
          <line x1="120" y1="80" x2="120" y2="85" stroke="#F2EFE9" strokeWidth="1" />

          {nodes.map((node) => {
            const rad = ((node.angleDeg - 90) * Math.PI) / 180;
            const nx = 120 + Math.cos(rad) * 64;
            const ny = 100 + Math.sin(rad) * 64;
            const isActive = node.active && !estopActive;
            const isHazard = node.intensity >= 90;
            const strokeColor = isHazard ? '#E85D2A' : '#F2EFE9';

            return (
              <g
                key={node.zone}
                role="button"
                tabIndex={0}
                aria-label={`Trigger haptic node N${node.zone} at ${node.angleDeg} degrees`}
                onClick={() => void triggerHapticNode(node.zone, 88, 240)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void triggerHapticNode(node.zone, 88, 240);
                  }
                }}
                onMouseEnter={() => setHoveredZone(node.zone)}
                onMouseLeave={() => setHoveredZone(null)}
                className="cursor-pointer focus:outline-none"
              >
                {isActive && (
                  <circle
                    cx={nx}
                    cy={ny}
                    r="12"
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="1"
                  >
                    <animate
                      attributeName="r"
                      from="10"
                      to="24"
                      dur="0.7s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      from="0.9"
                      to="0"
                      dur="0.7s"
                      repeatCount="indefinite"
                    />
                  </circle>
                )}

                <circle
                  cx={nx}
                  cy={ny}
                  r="10.5"
                  fill={isActive ? strokeColor : '#0A0A09'}
                  stroke={
                    isActive
                      ? strokeColor
                      : hoveredZone === node.zone
                        ? '#F2EFE9'
                        : 'rgba(242,239,233,0.34)'
                  }
                  strokeWidth="1"
                />
                <text
                  x={nx}
                  y={ny + 3.5}
                  textAnchor="middle"
                  fill={isActive ? '#0A0A09' : '#F2EFE9'}
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  N{node.zone}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Mirror Line: D2 · LED and D25 · OUT */}
      <div className="flex items-center justify-between border-t border-b border-[rgba(242,239,233,0.14)] py-2 mono-index">
        <span className="inline-flex items-center gap-2">
          <span
            className="w-2 h-2"
            style={{ backgroundColor: esp32D2 ? '#F2EFE9' : 'rgba(242,239,233,0.22)' }}
          />
          <span className={esp32D2 ? 'text-[#F2EFE9]' : 'text-[#9C988F]'}>D2 · LED</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            className="w-2 h-2"
            style={{ backgroundColor: esp32D25 ? '#E85D2A' : 'rgba(242,239,233,0.22)' }}
          />
          <span className={esp32D25 ? 'text-[#E85D2A]' : 'text-[#9C988F]'}>D25 · OUT</span>
        </span>
      </div>

      {/* Pattern Buttons */}
      <div className="grid grid-cols-3 gap-2 mono-index">
        <button
          type="button"
          disabled={estopActive}
          onClick={() => void triggerHapticPattern('DIRECTIONAL_HAZARD', 135)}
          className="py-1.5 border border-[rgba(242,239,233,0.2)] rounded-[2px] text-[#B5B0A6] hover:text-[#E85D2A] hover:border-[#E85D2A] disabled:opacity-35 transition-colors"
        >
          Hazard
        </button>
        <button
          type="button"
          disabled={estopActive}
          onClick={() => void triggerHapticPattern('ASCENDING_FATIGUE_BURST')}
          className="py-1.5 border border-[rgba(242,239,233,0.2)] rounded-[2px] text-[#B5B0A6] hover:text-[#F2EFE9] hover:border-[#F2EFE9] disabled:opacity-35 transition-colors"
        >
          Fatigue
        </button>
        <button
          type="button"
          disabled={estopActive}
          onClick={() => void triggerHapticPattern('INTENT_CONFIRM_DOUBLE_TAP')}
          className="py-1.5 border border-[rgba(242,239,233,0.2)] rounded-[2px] text-[#B5B0A6] hover:text-[#F2EFE9] hover:border-[#F2EFE9] disabled:opacity-35 transition-colors"
        >
          Confirm
        </button>
      </div>
    </div>
  );
};
