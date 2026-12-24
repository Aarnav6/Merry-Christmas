export type Gender = 'girl' | 'boy' | 'other';

export type HairStyle = 'short' | 'curly' | 'bob' | 'long' | 'ponytail' | 'bun';

export type Accessory = 'none' | 'santaHat' | 'scarf' | 'earmuffs';

export type AvatarPose =
  | 'idle'
  | 'walking'
  | 'cuddling'
  | 'balcony'
  | 'sitting'
  | 'balloon'
  | 'petting'
  | 'patting'
  | 'kissing'
  | 'hugging';

export type FrameId = 'sofa' | 'bed' | 'balcony';

export type CatId = 'mochi' | 'luna';

export type CouchZone = 'living' | 'balcony';

export type CouchTreat = 'coffee' | 'cake' | 'pasta';

export interface AvatarAppearance {
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  sweaterColor: string;
  pantsColor: string;
  bottomStyle: 'pants' | 'skirt';
  accessory: Accessory;
  accessoryColor: string;
}

export interface PartnerState {
  id: string;
  slot: 0 | 1;
  name: string;
  gender: Gender;
  appearance: AvatarAppearance;
  x: number;
  z: number;
  rotY: number;
  pose: AvatarPose;
  bedSide: 'left' | 'right' | null;
  actionNonce: number;
}

export interface CatState {
  id: CatId;
  name: string;
  x: number;
  z: number;
  rotY: number;
  mood: 'calm' | 'happy';
  purrNonce: number;
  lastPetBy?: string;
}

export interface WallFrameState {
  id: FrameId;
  label: string;
  imageDataUrl: string | null;
  caption: string;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  sentAt: number;
}

export interface RoomSnapshot {
  code: string;
  lightsOn: boolean;
  snowing: boolean;
  partners: PartnerState[];
  cats: CatState[];
  frames: WallFrameState[];
  chat: ChatMessage[];
  createdAt: number;
}

export interface NoticeEvent {
  id: number;
  text: string;
  kind: 'info' | 'warm';
}

export interface ColorSwatch {
  label: string;
  value: string;
  favorite?: boolean;
}

export const FAVORITE_COLORS: ColorSwatch[] = [
  { label: 'Lavender', value: '#b799dc', favorite: true },
  { label: 'Pink', value: '#ec8fb2', favorite: true },
];

export const SKIN_TONES: ColorSwatch[] = [
  { label: 'Fair', value: '#f5d7c3' },
  { label: 'Peach', value: '#ecc1a1' },
  { label: 'Warm', value: '#d7a078' },
  { label: 'Honey', value: '#be8359' },
  { label: 'Deep', value: '#8d583a' },
  { label: 'Espresso', value: '#5c3824' },
];

export const HAIR_COLORS: ColorSwatch[] = [
  ...FAVORITE_COLORS,
  { label: 'Raven', value: '#221d1f' },
  { label: 'Espresso', value: '#422c22' },
  { label: 'Chestnut', value: '#6f422b' },
  { label: 'Auburn', value: '#94432a' },
  { label: 'Honey', value: '#c79b5c' },
  { label: 'Silver', value: '#b9b4ba' },
];

export const SWEATER_COLORS: ColorSwatch[] = [
  ...FAVORITE_COLORS,
  { label: 'Cranberry', value: '#9c3238' },
  { label: 'Pine', value: '#2f5642' },
  { label: 'Cream', value: '#e7dfd1' },
  { label: 'Navy', value: '#2c3d59' },
  { label: 'Cocoa', value: '#6e4c3b' },
  { label: 'Amber', value: '#b57b3c' },
];

export const BOTTOM_COLORS: ColorSwatch[] = [
  ...FAVORITE_COLORS,
  { label: 'Slate', value: '#2d313d' },
  { label: 'Charcoal', value: '#3a3742' },
  { label: 'Cream', value: '#e5ddd0' },
  { label: 'Navy', value: '#25354f' },
  { label: 'Forest', value: '#294a39' },
  { label: 'Espresso', value: '#4a3329' },
];

export const ACCESSORY_COLORS: ColorSwatch[] = [
  ...FAVORITE_COLORS,
  { label: 'Crimson', value: '#b82e36' },
  { label: 'Ivory', value: '#f0e9dd' },
  { label: 'Pine', value: '#2e5942' },
  { label: 'Gold', value: '#d7a95f' },
  { label: 'Sky', value: '#7fa8d9' },
  { label: 'Plum', value: '#684066' },
];

export const HAIR_STYLES: { id: HairStyle; label: string }[] = [
  { id: 'short', label: 'Short' },
  { id: 'curly', label: 'Curly' },
  { id: 'bob', label: 'Bob' },
  { id: 'long', label: 'Long' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'bun', label: 'Bun' },
];

export const WALK_BOUNDS = {
  roomMinX: -4.4,
  roomMaxX: 4.5,
  roomMinZ: -2.8,
  roomMaxZ: 3.1,
  balconyMinX: 5.5,
  balconyMaxX: 8.1,
  balconyMinZ: -2.0,
  balconyMaxZ: 2.6,
};

export const BED_POSITIONS = {
  left: { x: -3.32, z: -1.48 },
  right: { x: -2.78, z: -1.48 },
};

export const BALCONY_SPOTS = [
  { x: 7.4, z: 0.25 },
  { x: 7.4, z: 1.15 },
];

export function defaultAppearanceForGender(gender: Gender): AvatarAppearance {
  if (gender === 'girl') {
    return {
      skin: '#ecc1a1',
      hairStyle: 'long',
      hairColor: '#422c22',
      sweaterColor: '#b799dc',
      pantsColor: '#2d313d',
      bottomStyle: 'skirt',
      accessory: 'scarf',
      accessoryColor: '#ec8fb2',
    };
  }
  if (gender === 'boy') {
    return {
      skin: '#d7a078',
      hairStyle: 'short',
      hairColor: '#221d1f',
      sweaterColor: '#2f5642',
      pantsColor: '#2c3340',
      bottomStyle: 'pants',
      accessory: 'santaHat',
      accessoryColor: '#b799dc',
    };
  }
  return {
    skin: '#f5d7c3',
    hairStyle: 'curly',
    hairColor: '#6f422b',
    sweaterColor: '#ec8fb2',
    pantsColor: '#3a3742',
    bottomStyle: 'pants',
    accessory: 'scarf',
    accessoryColor: '#b799dc',
  };
}
