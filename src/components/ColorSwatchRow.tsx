import { Heart } from 'lucide-react';
import type { ColorSwatch } from '../shared/types.ts';

interface Props {
  label: string;
  colors: ColorSwatch[];
  value: string;
  onChange: (val: string) => void;
  size?: 'sm' | 'md';
}

export function ColorSwatchRow({ label, colors, value, onChange, size = 'md' }: Props) {
  const dim = size === 'sm' ? 'w-6 h-6' : 'w-7 h-7';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#cfc7ba]">{label}</span>
        {colors.some((c) => c.favorite) && (
          <span className="inline-flex items-center gap-1 text-[10px] text-[#d6bde8]">
            <Heart className="w-2.5 h-2.5 fill-[#ec8fb2] text-[#ec8fb2]" />
            Fav: Lavender &amp; Pink
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {colors.map((c) => {
          const selected = value.toLowerCase() === c.value.toLowerCase();
          return (
            <button
              key={`${label}-${c.label}-${c.value}`}
              type="button"
              title={c.favorite ? `${c.label} (Favorite)` : c.label}
              aria-label={`${label}: ${c.label}${c.favorite ? ' favorite' : ''}`}
              onClick={() => onChange(c.value)}
              className={`relative ${dim} rounded-full transition-transform shrink-0 ${
                selected
                  ? 'ring-2 ring-offset-2 ring-offset-[#18141f] ring-[#f4efe6] scale-110'
                  : c.favorite
                    ? 'ring-2 ring-[#b799dc]/65 hover:scale-105'
                    : 'ring-1 ring-white/15 hover:scale-105'
              }`}
              style={{ backgroundColor: c.value }}
            >
              {c.favorite && (
                <Heart
                  className="absolute -top-1.5 -right-1.5 w-3 h-3 fill-[#ec8fb2] text-[#18141f] drop-shadow"
                  strokeWidth={2}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
