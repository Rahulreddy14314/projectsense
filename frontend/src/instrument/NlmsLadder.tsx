import React from 'react';
import { useSense } from '../context/SenseContext';

const TIERS = [
  { scale: 1, label: '1×', range: '≤4 mV', mu: '0.06' },
  { scale: 2, label: '2×', range: '>4 mV', mu: '0.12' },
  { scale: 3, label: '3×', range: '>8 mV', mu: '0.18' },
  { scale: 10, label: '10×', range: '>10 mV', mu: '0.60' },
  { scale: 15, label: '15×', range: '>40 mV', mu: '0.90' },
  { scale: 0, label: 'FROZEN', range: '>80 mV', mu: '0.00' },
];

interface NlmsLadderProps {
  variant?: 'compact' | 'full';
}

export const NlmsLadder: React.FC<NlmsLadderProps> = ({ variant = 'compact' }) => {
  const { latestFrame } = useSense();
  const esiMv = latestFrame?.esiMv ?? 1.8;
  const activeScale = latestFrame?.nlmsScale ?? 1;
  const hampelPct = latestFrame?.hampelReplacedPct ?? 0.0;
  const esiMode = latestFrame?.esiMode ?? 'SIMULATED_1KHZ_DRL';

  if (variant === 'full') {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between mono-index">
          <span className="text-[#B5B0A6]">6-TIER NLMS LADDER</span>
          <span className="text-[#F2EFE9]">
            {esiMv.toFixed(1)} mV ({esiMode === 'SIMULATED_1KHZ_DRL' ? '1kHz DRL' : 'ALPHA EST'})
          </span>
        </div>
        <div className="border-t border-[rgba(242,239,233,0.14)]">
          {TIERS.map((tier) => {
            const active = activeScale === tier.scale;
            return (
              <div
                key={tier.label}
                className="flex items-center justify-between py-2.5 border-b border-[rgba(242,239,233,0.12)] mono-index"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-2.5 h-2.5 border ${
                      active
                        ? tier.scale === 0
                          ? 'bg-[#E85D2A] border-[#E85D2A]'
                          : 'bg-[#F2EFE9] border-[#F2EFE9]'
                        : 'border-[rgba(242,239,233,0.3)]'
                    }`}
                  />
                  <span className={active ? 'text-[#F2EFE9]' : 'text-[#9C988F]'}>{tier.label}</span>
                </div>
                <div className="flex items-center gap-6">
                  <span className="text-[#9C988F]">{tier.range}</span>
                  <span className={active ? 'text-[#F2EFE9]' : 'text-[#9C988F]'}>μ={tier.mu}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="mono-index text-[#9C988F]">03 / SIGNAL INTEGRITY</div>

      <div>
        <div className="flex justify-between mono-index mb-1.5">
          <span className="text-[#B5B0A6]">
            {esiMode === 'SIMULATED_1KHZ_DRL' ? '1 KHZ ESI' : 'ALPHA ESI PROXY'}
          </span>
          <span className={esiMv > 80 ? 'text-[#E85D2A]' : 'text-[#F2EFE9]'}>
            {esiMv.toFixed(1)} mV
          </span>
        </div>
        <div className="h-[2px] w-full bg-[rgba(242,239,233,0.14)]">
          <div
            className={`h-full transition-all duration-150 ${
              esiMv > 80 ? 'bg-[#E85D2A]' : 'bg-[#56CFE1]'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, esiMv))}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 mono-index border-t border-[rgba(242,239,233,0.14)] pt-2.5">
        <span className="text-[#B5B0A6]">NLMS</span>
        <div className="flex items-center gap-2">
          {TIERS.map((tier) => {
            const active = activeScale === tier.scale;
            return (
              <span
                key={tier.label}
                className={
                  active
                    ? tier.scale === 0
                      ? 'text-[#E85D2A] underline underline-offset-4'
                      : 'text-[#F2EFE9] underline underline-offset-4'
                    : 'text-[#9C988F]'
                }
              >
                {tier.label}
              </span>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between mono-index pb-2.5 border-b border-[rgba(242,239,233,0.14)]">
        <span className="text-[#B5B0A6]">HAMPEL 3.0 MAD</span>
        <span className="text-[#F2EFE9]">{hampelPct.toFixed(2)}%</span>
      </div>
    </div>
  );
};
