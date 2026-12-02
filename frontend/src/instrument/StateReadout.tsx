import React from 'react';
import { useSense } from '../context/SenseContext';
import { DecodingParadigm, OperationalState } from '../types/sense';
import { DataTag } from './DataTag';

const STATE_WORDS: Record<OperationalState, { title: string; tone: string }> = {
  NOMINAL: { title: 'Nominal', tone: 'text-[#B5B0A6]' },
  SMR_INTENT_TRIGGERED: { title: 'Intent detected', tone: 'text-[#E85D2A]' },
  PRE_FATIGUE_WARNING: { title: 'Pre-fatigue', tone: 'text-[#E85D2A]' },
  ARTIFACT_FREEZE: { title: 'Adaptation frozen', tone: 'text-[#E85D2A]' },
  HAZARD_ALERT: { title: 'Hazard alert', tone: 'text-[#E85D2A]' },
  HAPTIC_FIRST_PIVOT: { title: 'Haptic-first pivot', tone: 'text-[#F2EFE9]' },
  EMERGENCY_STOP: { title: 'E-stop engaged', tone: 'text-[#E85D2A]' },
};

const PARADIGMS: DecodingParadigm[] = ['SMR', 'P300', 'SSSEP'];

export const StateReadout: React.FC = () => {
  const { latestFrame, config, updateConfig, addToast } = useSense();
  const state = latestFrame?.state ?? 'NOMINAL';
  const meta = STATE_WORDS[state];

  const focusScore = latestFrame?.focusScore ?? 44;
  const fatigueIndex = latestFrame?.fatigueIndex ?? 18;
  const amr = latestFrame?.amr ?? 1.0;

  const nudge = (delta: number) => {
    const next = Math.max(10, Math.min(300, Math.round(config.betaThreshold + delta)));
    void updateConfig({ betaThreshold: next });
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="mono-index text-[#9C988F]">01 / COGNITIVE STATE</span>
          <DataTag tag="LIVE" />
        </div>
        <div className={`font-display text-4xl leading-none ${meta.tone}`}>{meta.title}</div>
      </div>

      {/* Text selector: SMR · P300 · SSSEP */}
      <div className="flex items-center gap-4 border-b border-[rgba(242,239,233,0.14)] pb-3 mono-index">
        {PARADIGMS.map((p, idx) => {
          const active = config.paradigm === p;
          return (
            <React.Fragment key={p}>
              {idx > 0 && <span className="text-[#9C988F]">·</span>}
              <button
                type="button"
                aria-label={`Select ${p} paradigm`}
                onClick={() => void updateConfig({ paradigm: p })}
                className={`pb-0.5 border-b transition-colors ${
                  active
                    ? 'text-[#F2EFE9] border-[#F2EFE9]'
                    : 'text-[#9C988F] border-transparent hover:text-[#F2EFE9]'
                }`}
              >
                {p}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* 2px Hairline Meters */}
      <div className="space-y-3.5">
        <div>
          <div className="flex justify-between mono-index mb-1.5">
            <span className="text-[#B5B0A6]">FOCUS</span>
            <span className="text-[#F2EFE9]">{focusScore.toFixed(0)}%</span>
          </div>
          <div className="h-[2px] w-full bg-[rgba(242,239,233,0.14)]">
            <div
              className="h-full bg-[#F2EFE9] transition-all duration-150"
              style={{ width: `${Math.min(100, Math.max(0, focusScore))}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between mono-index mb-1.5">
            <span className="text-[#B5B0A6]">PRE-FATIGUE</span>
            <span
              className={
                fatigueIndex >= config.fatigueThreshold ? 'text-[#E85D2A]' : 'text-[#F2EFE9]'
              }
            >
              {fatigueIndex.toFixed(0)}%
            </span>
          </div>
          <div className="h-[2px] w-full bg-[rgba(242,239,233,0.14)]">
            <div
              className={`h-full transition-all duration-150 ${
                fatigueIndex >= config.fatigueThreshold ? 'bg-[#E85D2A]' : 'bg-[#9C988F]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, fatigueIndex))}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between mono-index mb-1.5">
            <span className="text-[#B5B0A6] inline-flex items-center gap-2">
              AMR (1.78× <DataTag tag="REF" />)
            </span>
            <span className="text-[#56CFE1]">{amr.toFixed(2)}×</span>
          </div>
          <div className="relative h-[2px] w-full bg-[rgba(242,239,233,0.14)]">
            <div
              className="h-full bg-[#56CFE1] transition-all duration-150"
              style={{ width: `${Math.min(100, (amr / 2.5) * 100)}%` }}
            />
            <span
              className="absolute -top-1 w-[1px] h-2.5 bg-[#F2EFE9]"
              style={{ left: `${(1.78 / 2.5) * 100}%` }}
              title="1.78× lab reference benchmark"
            />
          </div>
        </div>
      </div>

      {/* Monochrome Beta Threshold Slider (in a.u.) */}
      <div className="pt-2 border-t border-[rgba(242,239,233,0.14)] space-y-2.5">
        <div className="flex items-center justify-between mono-index">
          <label htmlFor="editorial-beta-slider" className="text-[#B5B0A6]">
            BETA THRESH (a.u.)
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Decrease Beta threshold by 5"
              onClick={() => nudge(-5)}
              className="px-2 py-0.5 border border-[rgba(242,239,233,0.2)] rounded-[2px] text-[#B5B0A6] hover:text-[#F2EFE9]"
            >
              −5
            </button>
            <span className="text-[#F2EFE9] min-w-[46px] text-center">
              {config.betaThreshold.toFixed(0)}
            </span>
            <button
              type="button"
              aria-label="Increase Beta threshold by 5"
              onClick={() => nudge(5)}
              className="px-2 py-0.5 border border-[rgba(242,239,233,0.2)] rounded-[2px] text-[#B5B0A6] hover:text-[#F2EFE9]"
            >
              +5
            </button>
          </div>
        </div>
        <input
          id="editorial-beta-slider"
          type="range"
          min={10}
          max={300}
          step={1}
          value={config.betaThreshold}
          onChange={(e) => void updateConfig({ betaThreshold: Number(e.target.value) })}
          className="w-full editorial-range"
        />

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() =>
              addToast(
                'info',
                'Unit calibration to µV is not yet calibrated — prototype displays arbitrary units (a.u.).',
              )
            }
            className="mono-index text-[#9C988F] hover:text-[#F2EFE9] underline underline-offset-4"
          >
            CALIBRATE UNITS
          </button>
          <span className="mono-index text-[#9C988F]">NOT YET CALIBRATED</span>
        </div>
      </div>
    </div>
  );
};
