import { useEffect } from 'react';
import { useSense } from '../context/SenseContext';

export function useKeyboardMap(scrollToInstrument: () => void): void {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    presentationMode,
    setPresentationMode,
    hardwareModalOpen,
    setHardwareModalOpen,
    calibrationModalOpen,
    setCalibrationModalOpen,
    setInstrumentTab,
    paused,
    setPaused,
    startCalibration,
    toggleRecording,
    config,
    updateConfig,
  } = useSense();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape') {
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        if (hardwareModalOpen) {
          setHardwareModalOpen(false);
          return;
        }
        if (calibrationModalOpen) {
          setCalibrationModalOpen(false);
          return;
        }
        if (presentationMode) {
          setPresentationMode(false);
          return;
        }
        return;
      }

      if (commandPaletteOpen) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setPaused(!paused);
      } else if (e.key === '1') {
        setInstrumentTab('waves');
        scrollToInstrument();
      } else if (e.key === '2') {
        setInstrumentTab('dsp');
        scrollToInstrument();
      } else if (e.key === '3') {
        setInstrumentTab('archive');
        scrollToInstrument();
      } else if (e.key.toLowerCase() === 'f') {
        setPresentationMode((prev) => !prev);
      } else if (e.key.toLowerCase() === 'm') {
        void updateConfig({ macEnabled: !config.macEnabled });
      } else if (e.key.toLowerCase() === 'r') {
        void toggleRecording();
      } else if (e.key.toLowerCase() === 'c') {
        setCalibrationModalOpen(true);
        void startCalibration();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    calibrationModalOpen,
    commandPaletteOpen,
    config.macEnabled,
    hardwareModalOpen,
    paused,
    presentationMode,
    scrollToInstrument,
    setCalibrationModalOpen,
    setCommandPaletteOpen,
    setHardwareModalOpen,
    setInstrumentTab,
    setPaused,
    setPresentationMode,
    startCalibration,
    toggleRecording,
    updateConfig,
  ]);
}
