import { useCallback, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

export function useReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function useLenis(
  paused: boolean,
  onScrollY?: (scrollY: number) => void,
): {
  scrollTo: (target: string | number, durationSec?: number) => void;
} {
  const lenisRef = useRef<Lenis | null>(null);
  const onScrollYRef = useRef(onScrollY);
  onScrollYRef.current = onScrollY;

  useEffect(() => {
    const updateProgressVar = (scrollY: number) => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const progress = Math.max(0, Math.min(1, scrollY / maxScroll));
      document.documentElement.style.setProperty('--scroll-progress', progress.toFixed(4));
      onScrollYRef.current?.(scrollY);
    };

    const prefersReduced = useReducedMotion();
    if (prefersReduced) {
      const onPassiveScroll = () => updateProgressVar(window.scrollY);
      onPassiveScroll();
      window.addEventListener('scroll', onPassiveScroll, { passive: true });
      return () => {
        window.removeEventListener('scroll', onPassiveScroll);
      };
    }

    const lenis = new Lenis({
      duration: 1.2,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', (instance: { scroll: number }) => {
      ScrollTrigger.update();
      updateProgressVar(instance.scroll);
    });

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    updateProgressVar(window.scrollY);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, []);

  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (paused) {
      lenis.stop();
    } else {
      lenis.start();
    }
  }, [paused]);

  const scrollTo = useCallback((target: string | number, durationSec = 1.1) => {
    const lenis = lenisRef.current;
    if (lenis) {
      lenis.scrollTo(target, { duration: durationSec });
      return;
    }
    if (typeof target === 'number') {
      window.scrollTo({ top: target, behavior: 'auto' });
    } else {
      const el = document.querySelector(target);
      el?.scrollIntoView({ behavior: 'auto' });
    }
  }, []);

  return { scrollTo };
}
