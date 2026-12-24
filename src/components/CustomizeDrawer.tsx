import { useState } from 'react';
import { X } from 'lucide-react';
import type { Accessory, AvatarAppearance, Gender, HairStyle } from '../shared/types.ts';
import {
  ACCESSORY_COLORS,
  BOTTOM_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  SKIN_TONES,
  SWEATER_COLORS,
} from '../shared/types.ts';
import { AvatarPreviewCard } from './AvatarPreviewCard.tsx';
import { ColorSwatchRow } from './ColorSwatchRow.tsx';

interface Props {
  initialName: string;
  initialGender: Gender;
  initialAppearance: AvatarAppearance;
  onSave: (name: string, gender: Gender, appearance: AvatarAppearance) => void;
  onClose: () => void;
}

export function CustomizeDrawer({ initialName, initialGender, initialAppearance, onSave, onClose }: Props) {
  const [name, setName] = useState(initialName);
  const [gender, setGender] = useState<Gender>(initialGender);
  const [appearance, setAppearance] = useState<AvatarAppearance>({
    ...initialAppearance,
    accessoryColor: initialAppearance.accessoryColor || '#b799dc',
  });

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-2xl rounded-2xl bg-[#18141f] border border-[#f4efe6]/14 p-6 shadow-2xl max-h-[90vh] overflow-y-auto noel-scroll">
        <div className="flex items-center justify-between pb-4 border-b border-[#f4efe6]/10">
          <h2 className="font-display text-2xl font-semibold text-[#f4efe6]">Customize Partner</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization drawer"
            className="p-2 rounded-lg text-[#b5ada0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-5 items-start">
          <AvatarPreviewCard name={name} appearance={appearance} />

          <div className="flex flex-col gap-3.5">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs text-[#cfc7ba]">
                Name
                <input
                  type="text"
                  maxLength={24}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 rounded-lg bg-[#221e2b] border border-[#f4efe6]/12 px-3 text-sm text-[#f4efe6]"
                />
              </label>

              <div className="flex flex-col gap-1 text-xs text-[#cfc7ba]">
                Gender
                <div className="grid grid-cols-3 gap-1 h-9 p-1 rounded-lg bg-[#221e2b]">
                  {(['girl', 'boy', 'other'] as Gender[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGender(g)}
                      className={`rounded-md text-xs capitalize ${
                        gender === g ? 'bg-[#f4efe6]/15 text-[#f4efe6]' : 'text-[#a69d91]'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-[#cfc7ba]">Hair Style</span>
              <div className="flex flex-wrap gap-1.5">
                {HAIR_STYLES.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() => setAppearance((a) => ({ ...a, hairStyle: hs.id as HairStyle }))}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                      appearance.hairStyle === hs.id
                        ? 'bg-[#f4efe6] text-[#17131d]'
                        : 'bg-[#221e2b] text-[#c7bfb2]'
                    }`}
                  >
                    {hs.label}
                  </button>
                ))}
              </div>
            </div>

            <ColorSwatchRow
              label="Skin Tone"
              colors={SKIN_TONES}
              value={appearance.skin}
              onChange={(skin) => setAppearance((a) => ({ ...a, skin }))}
              size="sm"
            />
            <ColorSwatchRow
              label="Hair Color"
              colors={HAIR_COLORS}
              value={appearance.hairColor}
              onChange={(hairColor) => setAppearance((a) => ({ ...a, hairColor }))}
              size="sm"
            />
            <ColorSwatchRow
              label="Sweater Color"
              colors={SWEATER_COLORS}
              value={appearance.sweaterColor}
              onChange={(sweaterColor) => setAppearance((a) => ({ ...a, sweaterColor }))}
              size="sm"
            />

            <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-3 items-start">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-[#cfc7ba]">Bottom</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#221e2b]">
                  {(['pants', 'skirt'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setAppearance((a) => ({ ...a, bottomStyle: b }))}
                      className={`py-1 rounded-md text-xs capitalize ${
                        appearance.bottomStyle === b ? 'bg-[#f4efe6]/15 text-[#f4efe6]' : 'text-[#a69d91]'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
              <ColorSwatchRow
                label="Bottom Color"
                colors={BOTTOM_COLORS}
                value={appearance.pantsColor}
                onChange={(pantsColor) => setAppearance((a) => ({ ...a, pantsColor }))}
                size="sm"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-[#cfc7ba]">Accessory</span>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#221e2b]">
                  {([
                    { id: 'none', label: 'None' },
                    { id: 'scarf', label: 'Scarf' },
                    { id: 'santaHat', label: 'Hat' },
                    { id: 'earmuffs', label: 'Earmuffs' },
                  ] as { id: Accessory; label: string }[]).map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setAppearance((a) => ({ ...a, accessory: acc.id }))}
                      className={`py-1.5 rounded-md text-xs whitespace-nowrap ${
                        appearance.accessory === acc.id ? 'bg-[#f4efe6]/15 text-[#f4efe6]' : 'text-[#a69d91]'
                      }`}
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>

              {appearance.accessory !== 'none' && (
                <ColorSwatchRow
                  label="Accessory Color"
                  colors={ACCESSORY_COLORS}
                  value={appearance.accessoryColor}
                  onChange={(accessoryColor) => setAppearance((a) => ({ ...a, accessoryColor }))}
                  size="sm"
                />
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[#c7bfb2] hover:text-[#f4efe6]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSave(name.trim() || initialName, gender, appearance);
                  onClose();
                }}
                className="px-5 py-2 rounded-lg bg-[#b799dc] hover:bg-[#c6ace6] text-[#18141f] text-xs font-semibold"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
