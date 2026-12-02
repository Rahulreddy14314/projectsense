import React, { useEffect, useState } from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

export const DevPerfHud: React.FC = () => {
  const [fps, setFps] = useState(60);
  const [triggers, setTriggers] = useState(0);

  const enabled =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === 'perf';

  useEffect(() => {
    if (!enabled) return;
    let frames = 0;
    let lastSample = performance.now();
    let rafId = 0;

    const loop = (now: number) => {
      frames += 1;
      if (now - lastSample >= 500) {
        const measured = Math.round((frames * 1000) / (now - lastSample));
        setFps(measured);
        setTriggers(ScrollTrigger.getAll().length);
        frames = 0;
        lastSample = now;
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 px-3 py-2 bg-[#111110] border border-[rgba(242,239,233,0.24)] mono-index text-[#F2EFE9]">
      FPS {fps} · SCROLLTRIGGERS {triggers}
    </div>
  );
};
