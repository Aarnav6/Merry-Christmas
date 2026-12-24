import { useState } from 'react';
import type { Accessory, AvatarAppearance, Gender, HairStyle } from '../shared/types.ts';
import {
  ACCESSORY_COLORS,
  BOTTOM_COLORS,
  defaultAppearanceForGender,
  HAIR_COLORS,
  HAIR_STYLES,
  SKIN_TONES,
  SWEATER_COLORS,
} from '../shared/types.ts';
import { AvatarPreviewCard } from './AvatarPreviewCard.tsx';
import { ColorSwatchRow } from './ColorSwatchRow.tsx';

interface LobbyOverlayProps {
  initialRoomCode: string;
  error: string | null;
  connecting: boolean;
  onSubmit: (payload: {
    mode: 'create' | 'join';
    code: string;
    name: string;
    gender: Gender;
    appearance: AvatarAppearance;
  }) => void;
}

export function LobbyOverlay({ initialRoomCode, error, connecting, onSubmit }: LobbyOverlayProps) {
  const [mode, setMode] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [code, setCode] = useState(initialRoomCode);
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>(initialRoomCode ? 'boy' : 'girl');
  const [appearance, setAppearance] = useState<AvatarAppearance>(() =>
    defaultAppearanceForGender(initialRoomCode ? 'boy' : 'girl'),
  );

  const handleGenderChange = (next: Gender) => {
    setGender(next);
    setAppearance(defaultAppearanceForGender(next));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      mode,
      code: code.trim().toUpperCase(),
      name: name.trim() || (gender === 'girl' ? 'Clara' : gender === 'boy' ? 'Leo' : 'Alex'),
      gender,
      appearance,
    });
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 sm:p-6 bg-[#0d0b14]/55 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-[#16131c]/95 border border-[#f4efe6]/12 p-6 sm:p-7 shadow-2xl my-auto">
        {/* Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#f4efe6]/10">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#f4efe6] [text-wrap:balance]">
              Noel Haven
            </h1>
            <p className="mt-1 text-sm text-[#c7bfb2]">
              A private Christmas room and moonlit balcony for two.
            </p>
          </div>

          {/* Mode Segmented Toggle */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#221e2b] shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'create'
                  ? 'bg-[#b799dc] text-[#17121e]'
                  : 'text-[#c7bfb2] hover:text-[#f4efe6]'
              }`}
            >
              Create Room
            </button>
            <button
              type="button"
              onClick={() => setMode('join')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'join'
                  ? 'bg-[#b799dc] text-[#17121e]'
                  : 'text-[#c7bfb2] hover:text-[#f4efe6]'
              }`}
            >
              Join Room
            </button>
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 grid grid-cols-1 md:grid-cols-[190px_1fr] gap-6 items-start">
          {/* Left: Live Model Preview + Privacy Line */}
          <div className="flex flex-col gap-3">
            <AvatarPreviewCard name={name} appearance={appearance} />
            <p className="text-[11px] leading-relaxed text-[#a69d91]">
              Rooms stay in memory only. Once both partners leave, all uploaded photos and room details are cleared.
            </p>
          </div>

          {/* Right: Room + Character Creator Controls */}
          <div className="flex flex-col gap-3.5 max-h-[65vh] overflow-y-auto noel-scroll pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs font-medium text-[#cfc7ba]">
                Your Name
                <input
                  type="text"
                  maxLength={24}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={gender === 'girl' ? 'e.g. Maya' : 'e.g. Noah'}
                  className="h-9 rounded-lg bg-[#221e2b] border border-[#f4efe6]/12 px-3 text-sm text-[#f4efe6] placeholder:text-[#7e7770]"
                />
              </label>

              {mode === 'join' ? (
                <label className="flex flex-col gap-1 text-xs font-medium text-[#cfc7ba]">
                  Room Code
                  <input
                    type="text"
                    maxLength={8}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="e.g. K9M4X2"
                    className="h-9 rounded-lg bg-[#221e2b] border border-[#f4efe6]/12 px-3 text-sm tracking-widest font-semibold text-[#f4efe6] placeholder:tracking-normal placeholder:font-normal placeholder:text-[#7e7770] tabular-nums"
                  />
                </label>
              ) : (
                <div className="flex flex-col gap-1 text-xs font-medium text-[#cfc7ba]">
                  Gender
                  <div className="grid grid-cols-3 gap-1 h-9 p-1 rounded-lg bg-[#221e2b] border border-[#f4efe6]/12">
                    {(['girl', 'boy', 'other'] as Gender[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => handleGenderChange(g)}
                        className={`rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                          gender === g ? 'bg-[#f4efe6]/15 text-[#f4efe6]' : 'text-[#a69d91] hover:text-[#f4efe6]'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {mode === 'join' && (
              <div className="flex flex-col gap-1 text-xs font-medium text-[#cfc7ba]">
                Gender
                <div className="grid grid-cols-3 gap-1 h-9 p-1 rounded-lg bg-[#221e2b] border border-[#f4efe6]/12 max-w-xs">
                  {(['girl', 'boy', 'other'] as Gender[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleGenderChange(g)}
                      className={`rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                        gender === g ? 'bg-[#f4efe6]/15 text-[#f4efe6]' : 'text-[#a69d91] hover:text-[#f4efe6]'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Hair Style */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[#cfc7ba]">Hair Style</span>
              <div className="flex flex-wrap gap-1.5">
                {HAIR_STYLES.map((hs) => (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={() => setAppearance((a) => ({ ...a, hairStyle: hs.id as HairStyle }))}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      appearance.hairStyle === hs.id
                        ? 'bg-[#f4efe6] text-[#17131d]'
                        : 'bg-[#221e2b] text-[#c7bfb2] hover:text-[#f4efe6]'
                    }`}
                  >
                    {hs.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Skin & Hair Colors (with Lavender & Pink Favs!) */}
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

            {/* Bottom Style & Color */}
            <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-3 items-start">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#cfc7ba]">Outfit Bottom</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#221e2b]">
                  {(['pants', 'skirt'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setAppearance((a) => ({ ...a, bottomStyle: b }))}
                      className={`py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                        appearance.bottomStyle === b
                          ? 'bg-[#f4efe6]/15 text-[#f4efe6]'
                          : 'text-[#a69d91] hover:text-[#f4efe6]'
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

            {/* Accessory Style & Lavender/Pink Color Option for EVERY Accessory! */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[#cfc7ba]">Accessory</span>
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
                      className={`py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        appearance.accessory === acc.id
                          ? 'bg-[#f4efe6]/15 text-[#f4efe6]'
                          : 'text-[#a69d91] hover:text-[#f4efe6]'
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

            {error && (
              <p className="text-xs text-[#f08c8c] bg-[#451d23]/60 border border-[#f08c8c]/25 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={connecting || (mode === 'join' && code.trim().length < 4)}
              className="mt-1 h-11 rounded-lg bg-[#b799dc] hover:bg-[#c6ace6] disabled:opacity-50 text-[#19141b] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {connecting
                ? mode === 'create'
                  ? 'Creating Room...'
                  : 'Joining Room...'
                : mode === 'create'
                  ? 'Create Room & Enter'
                  : 'Join Partner Room'}
            </button>
          </div>
        </form>

        <div className="mt-4 pt-3 border-t border-[#f4efe6]/10 text-center text-[11px] text-[#d6bde8]/85">
          Made by Aarnav With Love
        </div>
      </div>
    </div>
  );
}
