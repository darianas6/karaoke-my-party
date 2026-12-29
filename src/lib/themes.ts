import type { PartyTheme } from '../types/karaoke.ts';

export interface ThemeConfig {
  id: PartyTheme;
  label: string;
  tagline: string;
  frameImage: string | null;
  frameImageClass: string;
  /** When true, frameImage has a transparent center and layers cleanly above the video (pointer-events-none). */
  frameOverlay?: boolean;
  /** Tailwind inset classes positioning the inner video/presenter inside the frame cutout */
  windowInsetClass: string;
  accentTextClass: string;
  accentBgClass: string;
  accentBorderClass: string;
  swatchClass: string;
  presenterBgClass: string;
}

export const THEME_OPTIONS: ThemeConfig[] = [
  {
    id: 'classic',
    label: 'No Theme',
    tagline: 'Clean full-screen karaoke stage with no border frame',
    frameImage: null,
    frameImageClass: '',
    windowInsetClass: 'inset-0',
    accentTextClass: 'text-pink-300',
    accentBgClass: 'bg-gradient-to-r from-pink-500 via-fuchsia-400 to-sky-300',
    accentBorderClass: 'border-pink-400/45',
    swatchClass: 'from-pink-400 via-purple-600 to-sky-300',
    presenterBgClass: 'bg-gradient-to-br from-[#2b0b52] via-[#180733] to-[#0c041b]',
  },
  {
    id: 'birthday',
    label: 'Birthday',
    tagline: 'Disco balls, bunting flags, glitter stars & party confetti',
    frameImage: '/assets/aistudio/birthday_frame_overlay.png',
    frameImageClass: 'object-cover object-center scale-[1.14] -translate-y-[3.5%]',
    frameOverlay: true,
    windowInsetClass: 'inset-0',
    accentTextClass: 'text-pink-200',
    accentBgClass: 'bg-gradient-to-r from-pink-400 via-amber-200 to-sky-300',
    accentBorderClass: 'border-pink-300/45',
    swatchClass: 'from-pink-300 via-purple-300 to-sky-300',
    presenterBgClass: 'bg-gradient-to-br from-[#341040] via-[#1d0d2e] to-[#0e0619]',
  },
  {
    id: 'garden',
    label: 'Garden',
    tagline: 'Watercolor flowers, strawberries, butterfly & candles',
    frameImage: '/assets/aistudio/garden_frame_overlay.png',
    frameImageClass: 'object-cover object-center scale-[1.10]',
    frameOverlay: true,
    windowInsetClass: 'inset-0',
    accentTextClass: 'text-emerald-300',
    accentBgClass: 'bg-emerald-400',
    accentBorderClass: 'border-emerald-400/40',
    swatchClass: 'from-emerald-300 via-emerald-700 to-[#111e18]',
    presenterBgClass: 'bg-gradient-to-br from-[#10241b] via-[#121916] to-[#0b100e]',
  },
  {
    id: 'kpop',
    label: 'K-Pop',
    tagline: 'Pastel rainbows, sparkling stars & Y2K gems',
    frameImage: '/assets/aistudio/kpop_frame_overlay.png',
    frameImageClass: 'object-cover object-center scale-[1.04]',
    frameOverlay: true,
    windowInsetClass: 'inset-0',
    accentTextClass: 'text-fuchsia-300',
    accentBgClass: 'bg-gradient-to-r from-fuchsia-400 via-purple-400 to-cyan-300',
    accentBorderClass: 'border-fuchsia-400/45',
    swatchClass: 'from-pink-400 via-violet-500 to-cyan-300',
    presenterBgClass: 'bg-gradient-to-br from-[#2a0b4a] via-[#170b33] to-[#070a1c]',
  },
  {
    id: 'rock',
    label: 'Rock and Roll',
    tagline: 'Electric guitar, vinyl records, newspaper collage & star patches',
    frameImage: '/assets/aistudio/rock_frame_overlay.png',
    frameImageClass: 'object-cover object-center scale-[1.12]',
    frameOverlay: true,
    windowInsetClass: 'inset-0',
    accentTextClass: 'text-amber-300',
    accentBgClass: 'bg-gradient-to-r from-rose-500 via-orange-400 to-amber-300',
    accentBorderClass: 'border-rose-400/45',
    swatchClass: 'from-rose-500 via-orange-500 to-[#140e0e]',
    presenterBgClass: 'bg-gradient-to-br from-[#2b0f12] via-[#191112] to-[#0b0808]',
  },
];

export const CUSTOM_FRAME_WINDOW_CLASS = 'top-[10%] right-[10%] bottom-[10%] left-[10%] rounded-lg';

export function getThemeConfig(theme?: PartyTheme): ThemeConfig {
  return THEME_OPTIONS.find((opt) => opt.id === theme) ?? THEME_OPTIONS[0];
}

export function getSafeFrameUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}
