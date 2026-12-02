import { useEffect, useRef } from 'react';

export interface CanvasSize {
  width: number;
  height: number;
  dpr: number;
}

/**
 * Observes ONLY the fixed-height wrapper div, measures via Math.floor,
 * and resizes the canvas buffer only when width or height changes by > 1px.
 */
export function useCanvasSize(
  wrapperRef: React.RefObject<HTMLDivElement | null>,
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  onResize?: (size: CanvasSize) => void,
  dprMultiplier = 1,
): React.MutableRefObject<CanvasSize> {
  const sizeRef = useRef<CanvasSize>({ width: 0, height: 0, dpr: 1 });
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapper || !canvas) return;

    const applySize = (rawW: number, rawH: number) => {
      const w = Math.max(64, Math.floor(rawW));
      const h = Math.max(64, Math.floor(rawH));
      const prev = sizeRef.current;
      if (prev.width !== 0 && Math.abs(w - prev.width) <= 1 && Math.abs(h - prev.height) <= 1) {
        return;
      }
      const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
      const dpr = Math.max(0.5, baseDpr * dprMultiplier);
      sizeRef.current = { width: w, height: h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      onResizeRef.current?.(sizeRef.current);
    };

    const rect = wrapper.getBoundingClientRect();
    applySize(rect.width, rect.height);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        applySize(entry.contentRect.width, entry.contentRect.height);
      }
    });
    ro.observe(wrapper);

    return () => {
      ro.disconnect();
    };
  }, [wrapperRef, canvasRef, dprMultiplier]);

  return sizeRef;
}
