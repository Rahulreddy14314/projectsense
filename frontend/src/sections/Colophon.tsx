import React from 'react';
import { useSense } from '../context/SenseContext';

interface ColophonProps {
  onTop: () => void;
}

export const Colophon: React.FC<ColophonProps> = ({ onTop }) => {
  const { setHardwareModalOpen, setPresentationMode, setCommandPaletteOpen } = useSense();

  return (
    <footer
      id="act-06"
      className="bg-[#0A0A09] text-[#F2EFE9] border-t border-[rgba(242,239,233,0.14)] pt-24 pb-14 section-gutters"
    >
      <div
        className="font-display text-[#F2EFE9] w-full border-b border-[rgba(242,239,233,0.14)] pb-12 mb-10"
        style={{
          fontSize: 'clamp(3rem, 11vw, 9.5rem)',
          lineHeight: 0.9,
          letterSpacing: '-0.025em',
        }}
      >
        PROJECT SENSE
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mono-index">
        <div className="text-[#B5B0A6]">
          <a
            href="https://kritamlabs.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#F2EFE9] hover:underline underline-offset-4 transition-colors"
          >
            KRITHAM LABS
          </a>{' '}
          · HYDERABAD
        </div>
        <div className="text-[#9C988F]">
          DESIGNED WITH REFERENCE TO IEC 60601-1 · CERTIFICATION PLANNED
        </div>
        <div className="flex flex-wrap items-center lg:justify-end gap-5 text-[#B5B0A6]">
          <button
            type="button"
            onClick={onTop}
            className="hover:text-[#F2EFE9] transition-colors"
          >
            Top ↑
          </button>
          <button
            type="button"
            onClick={() => setHardwareModalOpen(true)}
            className="hover:text-[#F2EFE9] transition-colors"
          >
            Hardware Setup
          </button>
          <button
            type="button"
            onClick={() => setPresentationMode(true)}
            className="hover:text-[#F2EFE9] transition-colors"
          >
            Presentation Mode [F]
          </button>
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="hover:text-[#F2EFE9] transition-colors"
          >
            Command Palette [⌘K]
          </button>
        </div>
      </div>
    </footer>
  );
};
