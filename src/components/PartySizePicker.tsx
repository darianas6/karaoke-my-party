import { Minus, Plus } from 'lucide-react';
import { clampPartySize, getGroupLabel } from '../types/karaoke.ts';

interface PartySizePickerProps {
  partySize: number;
  extraNames: string;
  onPartySizeChange: (next: number) => void;
  onExtraNamesChange: (next: string) => void;
  label?: string;
  compact?: boolean;
  hideExtraNames?: boolean;
}

export function PartySizePicker({
  partySize,
  extraNames,
  onPartySizeChange,
  onExtraNamesChange,
  label = 'How many singing?',
  compact = false,
  hideExtraNames = false,
}: PartySizePickerProps) {
  const safeSize = clampPartySize(partySize);
  const showExtras = !hideExtraNames && safeSize >= 2;
  const groupLabel = getGroupLabel(safeSize);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <label className="block text-xs font-medium text-[#d6c2ea]">{label}</label>

      <div className="flex flex-wrap items-center gap-3">
        <div
          className="inline-flex items-center rounded-xl border border-pink-300/25 bg-[#12052a]/80"
          role="group"
          aria-label={label}
        >
          <button
            type="button"
            disabled={safeSize <= 1}
            onClick={() => onPartySizeChange(safeSize - 1)}
            aria-label="Fewer people"
            className="flex h-[40px] w-10 items-center justify-center text-[#d6c2ea] transition-colors hover:text-white disabled:opacity-30 cursor-pointer"
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="number"
            min={1}
            max={20}
            value={safeSize}
            onChange={(e) => onPartySizeChange(clampPartySize(e.target.value))}
            aria-label="Number of singers"
            className="h-[40px] w-12 border-x border-pink-300/15 bg-transparent text-center font-mono text-sm font-bold text-white tabular-nums focus:outline-none"
          />
          <button
            type="button"
            disabled={safeSize >= 20}
            onClick={() => onPartySizeChange(safeSize + 1)}
            aria-label="More people"
            className="flex h-[40px] w-10 items-center justify-center text-[#d6c2ea] transition-colors hover:text-white disabled:opacity-30 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <span className="font-display text-base font-bold text-pink-300">
          {groupLabel}
        </span>
      </div>

      {showExtras && (
        <label className="block space-y-1.5 animate-fade-in">
          <span className="text-xs font-medium text-[#d6c2ea]">
            Singers names/group name <span className="font-normal text-[#a88ec9]">(optional)</span>
          </span>
          <input
            type="text"
            value={extraNames}
            onChange={(e) => onExtraNamesChange(e.target.value)}
            maxLength={100}
            placeholder="Singers names/group name"
            className="y2k-input min-h-[40px] w-full rounded-xl px-3.5 text-sm"
          />
        </label>
      )}
    </div>
  );
}
