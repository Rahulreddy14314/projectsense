import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { SenseProvider, useSense } from './context/SenseContext';
import { useKeyboardMap } from './hooks/useKeyboardMap';
import { useLenis } from './hooks/useLenis';
import { CalibrationOverlay } from './overlays/CalibrationOverlay';
import { CommandPalette } from './overlays/CommandPalette';
import { DevPerfHud } from './overlays/DevPerfHud';
import { HardwareDrawer } from './overlays/HardwareDrawer';
import { PresentationMode } from './overlays/PresentationMode';
import { Architecture } from './sections/Architecture';
import { Bottleneck } from './sections/Bottleneck';
import { Colophon } from './sections/Colophon';
import { FieldOps } from './sections/FieldOps';
import { Hero } from './sections/Hero';
import { LiveInstrument } from './sections/LiveInstrument';
import { Roadmap } from './sections/Roadmap';
import { WhyDifferent } from './sections/WhyDifferent';

const NAV_LINKS = [
  { id: 'act-01', label: '01 Vision' },
  { id: 'act-02', label: '02 Architecture' },
  { id: 'act-03', label: '03 Live Instrument' },
  { id: 'act-05', label: '05 Field Ops' },
];

const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useSense();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-md">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-center justify-between gap-4 px-4 py-3 bg-[#111110] border rounded-[2px] text-sm ${
            t.severity === 'error'
              ? 'border-[#E85D2A] text-[#F2EFE9]'
              : 'border-[rgba(242,239,233,0.24)] text-[#F2EFE9]'
          }`}
        >
          <div className="flex items-center gap-3 flex-wrap">
            <span>{t.message}</span>
            {t.actionLabel && t.onAction && (
              <button
                type="button"
                onClick={() => {
                  t.onAction?.();
                  dismissToast(t.id);
                }}
                className="mono-index text-[#56CFE1] underline underline-offset-4"
              >
                {t.actionLabel}
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(t.id)}
            className="text-[#B5B0A6] hover:text-[#F2EFE9] shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.35} />
          </button>
        </div>
      ))}
    </div>
  );
};

const ScrollExperience: React.FC = () => {
  const {
    connectionStatus,
    webSerialActive,
    hardwareModalOpen,
    setHardwareModalOpen,
    calibrationModalOpen,
    commandPaletteOpen,
    presentationMode,
    registerArchiveOpener,
  } = useSense();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pillRef = useRef<HTMLElement | null>(null);
  const navLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  const lenisPaused =
    hardwareModalOpen ||
    calibrationModalOpen ||
    commandPaletteOpen ||
    presentationMode ||
    mobileMenuOpen;

  // Toggle data-compact directly on the DOM node (zero React re-renders on scroll)
  const handleScrollMetric = useCallback((scrollY: number) => {
    const pill = pillRef.current;
    if (!pill) return;
    const isCompact = scrollY > 80;
    if (pill.dataset.compact !== String(isCompact)) {
      pill.dataset.compact = String(isCompact);
    }
  }, []);

  const { scrollTo } = useLenis(lenisPaused, handleScrollMetric);

  const scrollToInstrument = useCallback(() => {
    scrollTo('#act-03', 0.9);
  }, [scrollTo]);

  useEffect(() => {
    registerArchiveOpener(scrollToInstrument);
  }, [registerArchiveOpener, scrollToInstrument]);

  useKeyboardMap(scrollToInstrument);

  // Single IntersectionObserver for light section inversion and active section underline
  useEffect(() => {
    if (presentationMode) return;
    const sectionIds = ['act-01', 'act-02', 'act-03', 'act-05'];
    const observed = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (observed.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const pill = pillRef.current;
        for (const entry of entries) {
          const id = entry.target.id;
          if (id === 'act-02' && pill) {
            pill.dataset.light = String(entry.isIntersecting);
          }
          const linkEl = navLinkRefs.current[id];
          if (linkEl) {
            if (entry.isIntersecting) {
              Object.values(navLinkRefs.current).forEach((a) => {
                if (a) a.dataset.active = 'false';
              });
              linkEl.dataset.active = 'true';
            }
          }
        }
      },
      {
        rootMargin: '-28px 0px -75% 0px',
        threshold: 0,
      },
    );

    observed.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [presentationMode]);

  const hwLive = connectionStatus.serialConnected || webSerialActive;
  const navStatusLabel = !hwLive
    ? 'SIMULATOR'
    : connectionStatus.serialConnected
      ? `${connectionStatus.portPath ?? 'ESP32'} · LIVE`
      : 'WEB SERIAL · LIVE';

  if (presentationMode) {
    return (
      <>
        <PresentationMode />
        <HardwareDrawer />
        <CalibrationOverlay />
        <CommandPalette onNavigateSection={(sel) => scrollTo(sel, 0.9)} />
        <ToastStack />
        <DevPerfHud />
      </>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#0A0A09] text-[#F2EFE9]">
      {/* Floating Centered Pill Navigation */}
      <nav
        ref={pillRef}
        aria-label="Primary"
        data-compact="false"
        data-light="false"
        className="floating-pill flex items-center gap-3.5"
      >
        {/* 1. Plain Text Wordmark + clickable 12px KRITHAM LABS superscript */}
        <div className="inline-flex items-baseline gap-1.5 whitespace-nowrap shrink-0">
          <a
            href="#act-00"
            onClick={(e) => {
              e.preventDefault();
              scrollTo('#act-00', 1.1);
            }}
            className="font-display text-[20px] leading-none tracking-[-0.02em]"
          >
            PROJECT SENSE
          </a>
          <sup className="mono-index opacity-75 hover:opacity-100 transition-opacity">
            <a
              href="https://kritamlabs.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Visit Kritham Labs website"
              className="hover:underline underline-offset-4"
            >
              KRITHAM LABS
            </a>
          </sup>
        </div>

        {/* 2. 1px vertical divider, 16px tall */}
        <span aria-hidden="true" className="hidden md:inline-block w-px h-4 bg-current opacity-20 shrink-0" />

        {/* 3. Four section links (desktop) */}
        <div className="hidden md:flex pill-links-group shrink-0">
          {NAV_LINKS.map((link) => (
            <a
              key={link.id}
              ref={(el) => {
                navLinkRefs.current[link.id] = el;
              }}
              href={`#${link.id}`}
              data-active="false"
              onClick={(e) => {
                e.preventDefault();
                scrollTo(`#${link.id}`, 1.1);
              }}
              className="mono-index whitespace-nowrap py-0.5 border-b border-transparent data-[active='true']:border-current opacity-75 hover:opacity-100 data-[active='true']:opacity-100 transition-opacity"
            >
              {link.label}
            </a>
          ))}
        </div>

        {/* 4. Status Dot (6px) + Mono Label */}
        <button
          type="button"
          aria-label="Open hardware drawer"
          onClick={() => setHardwareModalOpen(true)}
          className="hidden sm:inline-flex items-center gap-2 mono-index whitespace-nowrap opacity-85 hover:opacity-100 shrink-0"
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: hwLive ? '#B8F135' : '#5C5953' }}
          />
          <span>{navStatusLabel}</span>
        </button>

        {/* 5. Pill-Shaped Primary CTA Button */}
        <button
          type="button"
          onClick={() => scrollTo('#act-03', 0.9)}
          className="hidden md:inline-flex items-center justify-center h-8 px-3.5 rounded-full pill-cta mono-index whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
        >
          ENTER INSTRUMENT ↘
        </button>

        {/* Mobile (<768px) INDEX Toggle */}
        <button
          type="button"
          aria-label="Toggle navigation index"
          onClick={() => setMobileMenuOpen((p) => !p)}
          className="md:hidden inline-flex items-center justify-center h-8 px-3 rounded-full border border-current/25 mono-index whitespace-nowrap shrink-0"
        >
          {mobileMenuOpen ? 'CLOSE' : 'INDEX'}
        </button>

        {/* 1px Scroll Progress Hairline Inside Bottom Edge of Pill */}
        <div aria-hidden="true" className="pill-progress-bar">
          <div className="pill-progress-fill" />
        </div>
      </nav>

      {/* Mobile Full-Screen Hairline Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 bg-[#0A0A09] text-[#F2EFE9] pt-24 pb-10 section-gutters flex flex-col justify-between md:hidden">
          <div className="border-t border-[rgba(242,239,233,0.14)]">
            {NAV_LINKS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  scrollTo(`#${item.id}`, 0.9);
                }}
                className="block w-full text-left py-5 border-b border-[rgba(242,239,233,0.14)] font-display text-3xl text-[#F2EFE9]"
              >
                {item.label}
              </a>
            ))}
          </div>

          <div className="flex items-center justify-between mono-index text-[#B5B0A6]">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setHardwareModalOpen(true);
              }}
            >
              {navStatusLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                scrollTo('#act-03', 0.9);
              }}
              className="underline underline-offset-4 text-[#F2EFE9]"
            >
              ENTER INSTRUMENT ↘
            </button>
          </div>
        </div>
      )}

      {/* Editorial Acts + Colophon */}
      <main>
        <Hero onSkipToInstrument={scrollToInstrument} />
        <Bottleneck />
        <Architecture />
        <LiveInstrument />
        <WhyDifferent />
        <FieldOps />
        <Roadmap />
      </main>

      <Colophon onTop={() => scrollTo('#act-00', 1.1)} />

      {/* Overlays */}
      <HardwareDrawer />
      <CalibrationOverlay />
      <CommandPalette onNavigateSection={(sel) => scrollTo(sel, 0.9)} />
      <ToastStack />
      <DevPerfHud />
    </div>
  );
};

export function App(): React.ReactElement {
  return (
    <SenseProvider>
      <ScrollExperience />
    </SenseProvider>
  );
}

export default App;
