import React from 'react';
import { X } from 'lucide-react';
import { useSense } from '../context/SenseContext';

export const CalibrationOverlay: React.FC = () => {
  const {
    calibrationModalOpen,
    setCalibrationModalOpen,
    calibration,
    calibrationProgress,
    latestFrame,
    startCalibration,
  } = useSense();

  if (!calibrationModalOpen) return null;

  const isRunning = calibrationProgress?.active ?? false;
  const pct = calibrationProgress?.progressPct ?? (calibration.calibratedAt ? 100 : 0);
  const rem = calibrationProgress?.secondsRemaining ?? 5.0;

  const radius = 50;
  const circ = 2 * Math.PI * radius;
  const offset = circ * (1 - pct / 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={() => setCalibrationModalOpen(false)}
    >
      <div
        role="dialog"
        aria-label="5-second resting baseline calibration"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#111110] text-[#F2EFE9] border border-[rgba(242,239,233,0.18)] rounded-[2px] p-8 space-y-6"
      >
        <div className="flex items-start justify-between border-b border-[rgba(242,239,233,0.14)] pb-4">
          <div>
            <div className="mono-index text-[#B5B0A6]">RESTING BASELINE</div>
            <div className="font-display text-3xl text-[#F2EFE9] mt-1">
              5-Second Calibration
            </div>
          </div>
          <button
            type="button"
            aria-label="Close calibration overlay"
            onClick={() => setCalibrationModalOpen(false)}
            className="p-1.5 border border-[rgba(242,239,233,0.2)] rounded-[2px] text-[#B5B0A6] hover:text-[#F2EFE9]"
          >
            <X className="w-4 h-4" strokeWidth={1.35} />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-8 py-2">
          <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
            <svg className="w-32 h-32 -rotate-90" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="rgba(242,239,233,0.14)"
                strokeWidth="2"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={isRunning ? '#56CFE1' : '#F2EFE9'}
                strokeWidth="2.5"
                strokeDasharray={circ}
                strokeDashoffset={offset}
                className="transition-all duration-150"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center mono-index">
              <span className="text-lg text-[#F2EFE9]">
                {isRunning ? `${rem.toFixed(1)}S` : calibration.calibratedAt ? 'LOCKED' : '5.0S'}
              </span>
              {isRunning && <span className="text-[#56CFE1]">{pct}%</span>}
            </div>
          </div>

          <div className="flex-1 space-y-3 w-full">
            <div className="flex justify-between mono-index border-b border-[rgba(242,239,233,0.12)] pb-2">
              <span className="text-[#B5B0A6]">LIVE ALPHA</span>
              <span className="text-[#56CFE1]">
                {(latestFrame?.clean.alpha ?? 0).toFixed(1)} a.u.
              </span>
            </div>
            <div className="flex justify-between mono-index border-b border-[rgba(242,239,233,0.12)] pb-2">
              <span className="text-[#B5B0A6]">LIVE BETA</span>
              <span className="text-[#F2EFE9]">
                {(latestFrame?.clean.beta ?? 0).toFixed(1)} a.u.
              </span>
            </div>
            <div className="flex justify-between mono-index border-b border-[rgba(242,239,233,0.12)] pb-2">
              <span className="text-[#B5B0A6]">BASELINE ALPHA</span>
              <span className="text-[#F2EFE9]">{calibration.baselineAlpha.toFixed(1)} a.u.</span>
            </div>
            <div className="flex justify-between mono-index">
              <span className="text-[#B5B0A6]">AUTO BETA THRESH</span>
              <span className="text-[#F2EFE9]">
                {calibration.recommendedBetaThreshold.toFixed(1)} a.u.
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-[rgba(242,239,233,0.14)] mono-index">
          <button
            type="button"
            onClick={() => setCalibrationModalOpen(false)}
            className="px-4 py-2 rounded-[2px] border border-[rgba(242,239,233,0.2)] text-[#B5B0A6] hover:text-[#F2EFE9]"
          >
            CLOSE
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => void startCalibration()}
            className="px-4 py-2 rounded-[2px] border border-[#F2EFE9] text-[#F2EFE9] disabled:opacity-40"
          >
            {isRunning ? 'CALIBRATING...' : 'START CALIBRATION'}
          </button>
        </div>
      </div>
    </div>
  );
};
