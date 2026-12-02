import React, { useState } from 'react';
import { useSense } from '../context/SenseContext';
import { AuditSeverity } from '../types/sense';

export const AuditFeed: React.FC = () => {
  const { auditLogs, clearAuditLogs } = useSense();
  const [filter, setFilter] = useState<'ALL' | AuditSeverity>('ALL');

  const filtered =
    filter === 'ALL' ? auditLogs : auditLogs.filter((evt) => evt.severity === filter);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between mono-index">
        <div className="flex items-center gap-2.5">
          {(['ALL', 'SUCCESS', 'WARN', 'CRITICAL'] as const).map((sev) => (
            <button
              key={sev}
              type="button"
              onClick={() => setFilter(sev)}
              className={`transition-colors ${
                filter === sev
                  ? 'text-[#F2EFE9] underline underline-offset-4'
                  : 'text-[#9C988F] hover:text-[#F2EFE9]'
              }`}
            >
              {sev === 'SUCCESS' ? 'TRIG' : sev === 'CRITICAL' ? 'CRIT' : sev}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={clearAuditLogs}
          className="text-[#9C988F] hover:text-[#F2EFE9] transition-colors"
        >
          CLEAR
        </button>
      </div>

      <div
        data-lenis-prevent
        className="h-[200px] overflow-y-auto pr-1 space-y-1.5 font-mono text-xs"
      >
        {filtered.length === 0 ? (
          <div className="text-[#9C988F] py-10 text-center mono-index">NO EVENTS</div>
        ) : (
          filtered.slice(0, 50).map((evt) => (
            <div
              key={evt.id}
              className="flex items-start gap-2 py-1 border-b border-[rgba(242,239,233,0.08)]"
            >
              <span className="text-[#9C988F] tabular-nums shrink-0">
                {new Date(evt.timestamp).toLocaleTimeString()}
              </span>
              <span
                className={`shrink-0 ${
                  evt.severity === 'CRITICAL'
                    ? 'text-[#E85D2A]'
                    : evt.severity === 'WARN'
                      ? 'text-[#F2EFE9]'
                      : 'text-[#B5B0A6]'
                }`}
              >
                [{evt.category}]
              </span>
              <span className="text-[#B5B0A6] leading-snug break-words">{evt.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
