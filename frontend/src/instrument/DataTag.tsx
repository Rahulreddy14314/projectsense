import React from 'react';

export type MetricTag = 'REF' | 'TARGET' | 'MODELED' | 'LIVE';

const TAG_STYLE: Record<MetricTag, string> = {
  REF: 'border-[rgba(242,239,233,0.28)] text-[#9C988F]',
  TARGET: 'border-[rgba(86,207,225,0.45)] text-[#56CFE1]',
  MODELED: 'border-[rgba(217,164,65,0.45)] text-[#D9A441]',
  LIVE: 'border-[rgba(184,241,53,0.45)] text-[#B8F135]',
};

const LIGHT_TAG_STYLE: Record<MetricTag, string> = {
  REF: 'border-[rgba(18,18,16,0.28)] text-[#4A4742]',
  TARGET: 'border-[#121210] text-[#121210]',
  MODELED: 'border-[rgba(18,18,16,0.45)] text-[#121210]',
  LIVE: 'border-[#121210] text-[#121210]',
};

export const DataTag: React.FC<{ tag: MetricTag; onLight?: boolean }> = ({
  tag,
  onLight = false,
}) => (
  <span
    className={`inline-block px-1.5 py-0.5 rounded-[2px] border font-mono text-[12px] leading-none tracking-[0.1em] uppercase align-middle ${
      onLight ? LIGHT_TAG_STYLE[tag] : TAG_STYLE[tag]
    }`}
  >
    {tag}
  </span>
);
