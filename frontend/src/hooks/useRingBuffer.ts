import { useSense } from '../context/SenseContext';

export function useRingBuffer() {
  const { ringBufferRef, latestFrame, paused } = useSense();
  return { ringBufferRef, latestFrame, paused };
}
