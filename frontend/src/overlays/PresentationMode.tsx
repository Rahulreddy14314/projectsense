import React, { useEffect, useRef, useState } from 'react';
import { useSense } from '../context/SenseContext';
import { BeltRing } from '../instrument/BeltRing';
import { OscilloscopeCanvas } from '../instrument/OscilloscopeCanvas';
import { StateReadout } from '../instrument/StateReadout';

export const PresentationMode: React.FC = () => {
  const { setPresentationMode, latestFrame, estopActive, toggleEstop } = useSense();
  const [showHint, setShowHint] = useState(true);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onMove = () => {
      setShowHint(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setShowHint(false), 2400);
    };
    window.addEventListener('mousemove', onMove);
    timerRef.current = window.setTimeout(() => setShowHint(false), 2400);
    return () => {
      window.removeEventListener('mousemove', onMove);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <div className="min-h-screen w-full bg-[#0A0A09] text-[#F2EFE9] flex flex-col justify-between p-6 lg:p-10 relative">
      {/* Floating Exit Hint on Mouse Move */}
      <div
        className={`fixed top-5 right-6 z-40 flex items-center gap-3 transition-opacity duration-300 ${
          showHint ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={() => void toggleEstop(!estopActive)}
          className={`px-3 py-1.5 rounded-[2px] border mono-index ${
            estopActive
              ? 'bg-[#E85D2A] border-[#E85D2A] text-[#0A0A09]'
              : 'bg-[#111110] border-[rgba(242,239,233,0.2)] text-[#F2EFE9]'
          }`}
        >
          E-STOP
        </button>
        <button
          type="button"
          onClick={() => setPresentationMode(false)}
          className="px-3 py-1.5 rounded-[2px] bg-[#111110] border border-[rgba(242,239,233,0.22)] mono-index text-[#F2EFE9]"
        >
          ESC · EXIT
        </button>
      </div>

      {/* Main Viewport Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start flex-1 my-auto">
        <div className="lg:col-span-8">
          <OscilloscopeCanvas tall />
        </div>
        <div className="lg:col-span-4 space-y-8 border-t lg:border-t-0 lg:border-l border-[rgba(242,239,233,0.12)] pt-6 lg:pt-0 lg:pl-8">
          <StateReadout />
          <BeltRing />
        </div>
      </div>

      {/* Bottom Strip */}
      <div className="pt-4 mt-6 border-t border-[rgba(242,239,233,0.12)] flex flex-wrap items-center justify-between gap-4 mono-index text-[#9C988F]">
        <span>
          <a
            href="https://kritamlabs.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#F2EFE9] hover:underline underline-offset-4 transition-colors"
          >
            KRITHAM LABS
          </a>{' '}
          // PROJECT SENSE // CLOSED-LOOP &lt; 25 MS
        </span>
        <span>LATENCY {(latestFrame?.latencyMs ?? 8.6).toFixed(1)} MS</span>
      </div>
    </div>
  );
};
