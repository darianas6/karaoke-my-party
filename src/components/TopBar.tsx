interface NavItem {
  id: string;
  label: string;
}

interface TopBarProps {
  onBrandClick: () => void;
  navItems: NavItem[];
  activeNavId?: string;
  onNavSelect: (id: string) => void;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
}

export const KMP_LOGO_URL =
  '/assets/aistudio/Pink_and_Neon_Y2K_Typography_Beauty_Store_Logo__2___1__6dd732f6.png';

export function TopBar({
  onBrandClick,
  navItems,
  activeNavId,
  onNavSelect,
  primaryActionLabel,
  onPrimaryAction,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-pink-300/20 bg-[#12052a]/80 backdrop-blur-md shadow-[0_4px_24px_rgba(9,2,24,0.5)]">
      <div className="mx-auto flex h-[72px] max-w-[1680px] items-center justify-between gap-2 px-3 sm:gap-6 sm:px-5 lg:px-6">
        <button
          type="button"
          onClick={onBrandClick}
          aria-label="Karaoke My Party home"
          className="flex items-center shrink-0 transition-transform hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
        >
          <img
            src={KMP_LOGO_URL}
            alt="Karaoke My Party"
            className="h-8 w-auto object-contain drop-shadow-[0_0_12px_rgba(255,46,151,0.45)] sm:h-12"
          />
        </button>

        {navItems.length > 0 && (
          <nav
            className={`${navItems.length <= 2 ? 'flex gap-3 sm:gap-7' : 'hidden md:flex gap-7'} items-center`}
            aria-label="Primary"
          >
            {navItems.map((item) => {
              const isActive = item.id === activeNavId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavSelect(item.id)}
                  className={`relative py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive ? 'text-white' : 'text-[#d6c2ea] hover:text-pink-200'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[19px] h-[3px] rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-400 to-sky-300" />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="y2k-btn-primary min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer sm:min-h-[40px] sm:px-4 sm:py-2 sm:text-sm"
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
