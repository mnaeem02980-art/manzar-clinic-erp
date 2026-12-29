import React, { useEffect, useRef, useState } from 'react';
import { Sun, Moon, ChevronDown, Check, Palette } from 'lucide-react';
import { ERP_THEMES, getNextTheme, getThemeMeta } from '../themes';

interface Props {
  theme: string;
  onThemeChange: (newThemeId: string) => void;
}

export const DisplayModeButton: React.FC<Props> = ({ theme, onThemeChange }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<string>('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const current = getThemeMeta(theme);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setToast(''), 1800);
  };

  // Single click cycles through ALL 10 complete Light & Dark color themes!
  const handleOneClickCycle = () => {
    const next = getNextTheme(theme);
    onThemeChange(next.id);
    showToast(`Display Mode (${next.num}/10): ${next.shortName} · ${next.mode}`);
  };

  return (
    <div ref={wrapRef} className="relative inline-flex items-center">
      {/* Unified 1-Click Display Mode Button + Optional Direct Picker Chevron */}
      <div className="inline-flex items-stretch rounded-xl overflow-hidden shadow-sm border border-c">
        <button
          type="button"
          onClick={handleOneClickCycle}
          aria-label="Change Display Mode"
          title="1-Click Complete Color Change (Cycles all 10 Light & Dark Display Modes)"
          className="btn-accent px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 sm:gap-2 active:scale-[0.98]"
        >
          <span
            className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-2 border-white/80 shrink-0 shadow-sm"
            style={{
              background: `linear-gradient(135deg, ${current.swatch} 50%, ${current.sidebarSwatch} 50%)`,
            }}
          />
          {current.mode === 'Dark' ? (
            <Moon className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
          ) : (
            <Sun className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
          )}
          <span className="whitespace-nowrap">
            <span className="hidden sm:inline">Display Mode: </span>
            <span className="underline decoration-white/50">{current.shortName}</span>
          </span>
          <span className="hidden sm:inline bg-black/20 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold">
            {current.num}/10
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Choose Specific Display Mode"
          aria-expanded={menuOpen}
          title="Pick any of the 10 Display Modes directly"
          className="surface-2 px-2 py-1.5 text-primary-c hover:opacity-85 inline-flex items-center justify-center border-l border-c"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Optional Direct 10-Theme Popover */}
      {menuOpen && (
        <div
          role="menu"
          aria-label="All 10 Display Modes"
          className="surface rounded-2xl p-2.5 w-64 shadow-2xl absolute right-0 top-full mt-2 z-50 space-y-1"
        >
          <div className="px-2 py-1 flex items-center justify-between text-[11px] font-bold text-muted-c border-b border-c mb-1">
            <span className="inline-flex items-center gap-1">
              <Palette className="w-3.5 h-3.5" /> 10 Display Modes
            </span>
            <span>Light &amp; Dark</span>
          </div>
          {ERP_THEMES.map((t) => {
            const active = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onThemeChange(t.id);
                  setMenuOpen(false);
                  showToast(`Display Mode (${t.num}/10): ${t.shortName} · ${t.mode}`);
                }}
                className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                  active ? 'badge-accent font-bold' : 'text-primary-c hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${t.swatch} 50%, ${t.sidebarSwatch} 50%)`,
                    }}
                  />
                  <span className="truncate">{t.label}</span>
                </span>
                <span className="flex items-center gap-1 shrink-0 text-[10px] opacity-80">
                  {t.mode}
                  {active && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Instant Visual Feedback Toast Pill */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 hero-banner px-4 py-2.5 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2 border border-white/20"
        >
          <Palette className="w-4 h-4" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};
