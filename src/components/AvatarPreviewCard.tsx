import type { AvatarAppearance } from '../shared/types.ts';

interface Props {
  name: string;
  appearance: AvatarAppearance;
}

export function AvatarPreviewCard({ name, appearance }: Props) {
  const accColor = appearance.accessoryColor || '#b799dc';

  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-[#201c28] border border-[#f4efe6]/10 px-4 py-5">
      <svg
        viewBox="0 0 120 154"
        className="w-28 h-36 select-none"
        role="img"
        aria-label={`${name || 'Partner'} avatar preview`}
      >
        {/* Ground shadow */}
        <ellipse cx="60" cy="145" rx="28" ry="6" fill="rgba(0,0,0,0.35)" />

        {/* Back hair */}
        {appearance.hairStyle === 'long' && (
          <path d="M35 45 Q30 92 34 106 L86 106 Q90 92 85 45 Z" fill={appearance.hairColor} />
        )}
        {appearance.hairStyle === 'bob' && (
          <rect x="33" y="34" width="54" height="38" rx="18" fill={appearance.hairColor} />
        )}
        {appearance.hairStyle === 'ponytail' && (
          <path d="M77 38 Q98 44 92 78 Q84 74 79 52 Z" fill={appearance.hairColor} />
        )}
        {appearance.hairStyle === 'bun' && (
          <circle cx="60" cy="14" r="10" fill={appearance.hairColor} />
        )}

        {/* Legs / Pants / Skirt */}
        {appearance.bottomStyle === 'skirt' ? (
          <>
            <rect x="46" y="106" width="10" height="34" rx="5" fill={appearance.skin} />
            <rect x="64" y="106" width="10" height="34" rx="5" fill={appearance.skin} />
            <path d="M40 94 L80 94 L87 122 L33 122 Z" fill={appearance.pantsColor} />
          </>
        ) : (
          <>
            <rect x="44" y="96" width="13" height="44" rx="6" fill={appearance.pantsColor} />
            <rect x="63" y="96" width="13" height="44" rx="6" fill={appearance.pantsColor} />
          </>
        )}

        {/* Cozy Shoes */}
        <ellipse cx="50" cy="141" rx="9" ry="5" fill="#423027" />
        <ellipse cx="70" cy="141" rx="9" ry="5" fill="#423027" />

        {/* Sweater Body & Arms */}
        <rect x="28" y="68" width="14" height="34" rx="7" fill={appearance.sweaterColor} />
        <rect x="78" y="68" width="14" height="34" rx="7" fill={appearance.sweaterColor} />
        <circle cx="35" cy="102" r="5.5" fill={appearance.skin} />
        <circle cx="85" cy="102" r="5.5" fill={appearance.skin} />
        <rect x="38" y="64" width="44" height="40" rx="14" fill={appearance.sweaterColor} />

        {/* Scarf (uses accessoryColor!) */}
        {appearance.accessory === 'scarf' && (
          <>
            <rect x="40" y="60" width="40" height="12" rx="6" fill={accColor} />
            <rect x="64" y="68" width="10" height="26" rx="4" fill={accColor} />
          </>
        )}

        {/* Neck & Head */}
        <rect x="53" y="56" width="14" height="12" rx="4" fill={appearance.skin} />
        <circle cx="60" cy="40" r="22" fill={appearance.skin} />

        {/* Top Hair */}
        <path d="M38 38 C38 20 82 20 82 38 C76 28 46 28 38 38 Z" fill={appearance.hairColor} />
        {appearance.hairStyle === 'curly' && (
          <g fill={appearance.hairColor}>
            <circle cx="42" cy="24" r="7" />
            <circle cx="52" cy="18" r="8" />
            <circle cx="64" cy="17" r="8" />
            <circle cx="76" cy="23" r="7" />
          </g>
        )}

        {/* Santa Hat (uses accessoryColor!) */}
        {appearance.accessory === 'santaHat' && (
          <g>
            <path d="M36 28 Q58 0 86 24 L82 28 Z" fill={accColor} />
            <rect x="35" y="23" width="50" height="9" rx="4.5" fill="#f3ede4" />
            <circle cx="87" cy="22" r="6" fill="#f3ede4" />
          </g>
        )}

        {/* Cozy Earmuffs (uses accessoryColor!) */}
        {appearance.accessory === 'earmuffs' && (
          <g>
            <path d="M36 40 Q36 14 60 14 Q84 14 84 40" stroke={accColor} strokeWidth="5" fill="none" />
            <ellipse cx="36" cy="42" rx="7" ry="10" fill={accColor} />
            <ellipse cx="84" cy="42" rx="7" ry="10" fill={accColor} />
          </g>
        )}

        {/* Eyes, Cheeks, Smile */}
        <circle cx="52" cy="42" r="2.6" fill="#241b1a" />
        <circle cx="68" cy="42" r="2.6" fill="#241b1a" />
        <circle cx="51" cy="41" r="0.9" fill="#ffffff" />
        <circle cx="67" cy="41" r="0.9" fill="#ffffff" />
        <ellipse cx="47" cy="47" rx="4" ry="2.2" fill="rgba(232,128,128,0.4)" />
        <ellipse cx="73" cy="47" rx="4" ry="2.2" fill="rgba(232,128,128,0.4)" />
        <path d="M55 49 Q60 54 65 49" stroke="#8b4b48" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>

      <div className="mt-2 text-sm font-medium text-[#f4efe6] truncate max-w-[140px]">
        {name.trim() || 'Your Avatar'}
      </div>
    </div>
  );
}
