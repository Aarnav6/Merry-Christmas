import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  AvatarAppearance,
  AvatarPose,
  CatId,
  CatState,
  ChatMessage,
  CouchTreat,
  CouchZone,
  FrameId,
  Gender,
  HairStyle,
  Accessory,
  PartnerState,
  RoomSnapshot,
  WallFrameState,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_IMAGE_CHARS = 750_000; // ~550 KB raw image limit
const EMPTY_ROOM_GRACE_MS = 3500;
const VALID_HAIR = new Set<HairStyle>(['short', 'curly', 'bob', 'long', 'ponytail', 'bun']);
const VALID_ACCESSORY = new Set<Accessory>(['none', 'santaHat', 'scarf', 'earmuffs']);
const VALID_GENDER = new Set<Gender>(['girl', 'boy', 'other']);
const VALID_FRAME_IDS = new Set<FrameId>(['sofa', 'bed', 'balcony']);
const VALID_CAT_IDS = new Set<CatId>(['mochi', 'luna']);
const VALID_POSES = new Set<AvatarPose>([
  'idle',
  'walking',
  'cuddling',
  'balcony',
  'sitting',
  'balloon',
  'petting',
  'patting',
  'kissing',
  'hugging',
]);
const VALID_TREATS = new Set<CouchTreat>(['coffee', 'cake', 'pasta']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

interface ConnectedPartner {
  state: PartnerState;
  token: string;
  socket: WebSocket | null;
}

interface InternalRoom {
  code: string;
  lightsOn: boolean;
  snowing: boolean;
  partners: Map<string, ConnectedPartner>;
  cats: CatState[];
  frames: WallFrameState[];
  chat: ChatMessage[];
  createdAt: number;
  cleanupTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, InternalRoom>();
const socketMeta = new Map<WebSocket, { code: string; partnerId: string }>();

function generateCode(): string {
  let code = '';
  do {
    code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += ROOM_CHARS[bytes[i] % ROOM_CHARS.length];
    }
  } while (rooms.has(code));
  return code;
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Guest';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned.length > 0 ? cleaned : 'Partner';
}

function sanitizeColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw) ? raw : fallback;
}

function sanitizeGender(raw: unknown): Gender {
  return typeof raw === 'string' && VALID_GENDER.has(raw as Gender) ? (raw as Gender) : 'other';
}

function sanitizeAppearance(raw: unknown, gender: Gender): AvatarAppearance {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<AvatarAppearance>;
  const defaultBottom = gender === 'girl' ? 'skirt' : 'pants';
  return {
    skin: sanitizeColor(input.skin, '#ecc1a1'),
    hairStyle:
      typeof input.hairStyle === 'string' && VALID_HAIR.has(input.hairStyle as HairStyle)
        ? (input.hairStyle as HairStyle)
        : gender === 'girl'
          ? 'long'
          : 'short',
    hairColor: sanitizeColor(input.hairColor, '#422c22'),
    sweaterColor: sanitizeColor(input.sweaterColor, gender === 'girl' ? '#9c3238' : '#2f5642'),
    pantsColor: sanitizeColor(input.pantsColor, '#2d313d'),
    bottomStyle: input.bottomStyle === 'skirt' || input.bottomStyle === 'pants' ? input.bottomStyle : defaultBottom,
    accessory:
      typeof input.accessory === 'string' && VALID_ACCESSORY.has(input.accessory as Accessory)
        ? (input.accessory as Accessory)
        : 'none',
    accessoryColor: sanitizeColor(input.accessoryColor, '#b799dc'),
  };
}

function clampCoord(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function createInitialFrames(): WallFrameState[] {
  return [
    { id: 'sofa', label: 'Living Room Frame', imageDataUrl: null, caption: 'Above the sofa', updatedAt: Date.now() },
    { id: 'bed', label: 'Bedroom Frame', imageDataUrl: null, caption: 'Above the bed', updatedAt: Date.now() },
    { id: 'balcony', label: 'Fireplace Frame', imageDataUrl: null, caption: 'Above the hearth', updatedAt: Date.now() },
  ];
}

function createInitialCats(): CatState[] {
  return [
    { id: 'mochi', name: 'Mochi', x: -1.15, z: 0.95, rotY: 0.65, mood: 'calm', purrNonce: 0 },
    { id: 'luna', name: 'Luna', x: 2.55, z: -0.45, rotY: -0.75, mood: 'calm', purrNonce: 0 },
  ];
}

function createRoom(): InternalRoom {
  const code = generateCode();
  const room: InternalRoom = {
    code,
    lightsOn: true,
    snowing: true,
    partners: new Map(),
    cats: createInitialCats(),
    frames: createInitialFrames(),
    chat: [],
    createdAt: Date.now(),
    cleanupTimer: null,
  };
  rooms.set(code, room);
  return room;
}

function destroyRoom(code: string) {
  const room = rooms.get(code);
  if (!room) return;
  if (room.cleanupTimer) {
    clearTimeout(room.cleanupTimer);
    room.cleanupTimer = null;
  }
  // Explicitly clear all photos, chat messages & partner records from memory
  for (const frame of room.frames) {
    frame.imageDataUrl = null;
  }
  room.frames.length = 0;
  room.chat.length = 0;
  room.partners.clear();
  room.cats.length = 0;
  rooms.delete(code);
}

function scheduleCleanupIfEmpty(room: InternalRoom, immediate = false) {
  const activeCount = Array.from(room.partners.values()).filter((p) => p.socket !== null).length;
  if (activeCount > 0 || room.partners.size > 0) {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
    return;
  }
  if (immediate) {
    destroyRoom(room.code);
    return;
  }
  if (!room.cleanupTimer) {
    room.cleanupTimer = setTimeout(() => {
      const latest = rooms.get(room.code);
      if (!latest) return;
      if (latest.partners.size === 0) {
        destroyRoom(room.code);
      }
    }, EMPTY_ROOM_GRACE_MS);
  }
}

function getRoomSnapshot(room: InternalRoom): RoomSnapshot {
  return {
    code: room.code,
    lightsOn: room.lightsOn,
    snowing: room.snowing,
    partners: Array.from(room.partners.values()).map((p) => p.state),
    cats: room.cats,
    frames: room.frames,
    chat: room.chat,
    createdAt: room.createdAt,
  };
}

function broadcast(room: InternalRoom, payload: Record<string, unknown>, excludeSocket?: WebSocket) {
  const message = JSON.stringify(payload);
  for (const p of room.partners.values()) {
    if (p.socket && p.socket !== excludeSocket && p.socket.readyState === WebSocket.OPEN) {
      p.socket.send(message);
    }
  }
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getAuthPartner(room: InternalRoom, token: unknown): ConnectedPartner | null {
  if (typeof token !== 'string' || token.length < 16) return null;
  for (const p of room.partners.values()) {
    const a = Buffer.from(p.token);
    const b = Buffer.from(token);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return p;
    }
  }
  return null;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Check if a room exists and how many seats are open
app.get('/api/rooms/:code', (req, res) => {
  const code = sanitizeRoomCode(req.params.code);
  const room = rooms.get(code);
  if (!room) {
    res.status(404).json({ exists: false, message: 'Room not found or already closed.' });
    return;
  }
  res.json({
    exists: true,
    code: room.code,
    partnerCount: room.partners.size,
    full: room.partners.size >= 2,
  });
});

// Upload or clear a wall frame image (in-memory only, wiped when both leave)
app.post('/api/rooms/:code/frames/:frameId', (req, res) => {
  const code = sanitizeRoomCode(req.params.code);
  const frameId = req.params.frameId as FrameId;
  const room = rooms.get(code);
  if (!room) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  if (!VALID_FRAME_IDS.has(frameId)) {
    res.status(400).json({ error: 'Invalid frame.' });
    return;
  }
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const partner = getAuthPartner(room, token);
  if (!partner) {
    res.status(403).json({ error: 'Not a member of this room.' });
    return;
  }

  const imageDataUrl = req.body?.imageDataUrl;
  const rawCaption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 48) : '';

  const frame = room.frames.find((f) => f.id === frameId);
  if (!frame) {
    res.status(404).json({ error: 'Frame not found.' });
    return;
  }

  if (imageDataUrl === null) {
    frame.imageDataUrl = null;
    frame.caption = rawCaption || frame.caption;
    frame.updatedAt = Date.now();
  } else {
    if (
      typeof imageDataUrl !== 'string' ||
      imageDataUrl.length > MAX_IMAGE_CHARS ||
      !IMAGE_DATA_URL_RE.test(imageDataUrl)
    ) {
      res.status(400).json({ error: 'Please upload a valid PNG, JPEG, or WebP photo under 550 KB.' });
      return;
    }
    frame.imageDataUrl = imageDataUrl;
    if (rawCaption) frame.caption = rawCaption;
    frame.updatedAt = Date.now();
  }

  broadcast(room, {
    type: 'frame:updated',
    frame,
    by: partner.state.name,
  });

  res.json({ ok: true, frame });
});

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 900_000 });

  wss.on('connection', (ws) => {
    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8'));
      } catch {
        sendJson(ws, { type: 'error', message: 'Invalid message format.' });
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'room:create' || type === 'room:join') {
        // Leave any previous room on this socket first
        detachSocket(ws, true);

        let room: InternalRoom | undefined;
        if (type === 'room:create') {
          room = createRoom();
        } else {
          const code = sanitizeRoomCode(msg.code);
          room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'error', message: 'No active room found with that code. Check the code or create a new room.' });
            return;
          }
          if (room.partners.size >= 2) {
            sendJson(ws, { type: 'error', message: 'This room already has two partners inside.' });
            return;
          }
        }

        if (room.cleanupTimer) {
          clearTimeout(room.cleanupTimer);
          room.cleanupTimer = null;
        }

        const usedSlots = new Set(Array.from(room.partners.values()).map((p) => p.state.slot));
        const slot: 0 | 1 = usedSlots.has(0) ? 1 : 0;
        const gender = sanitizeGender(msg.gender);
        const appearance = sanitizeAppearance(msg.appearance, gender);
        const name = sanitizeName(msg.name);
        const id = crypto.randomUUID();
        const token = crypto.randomBytes(24).toString('hex');

        const startX = slot === 0 ? 0.35 : 1.55;
        const startZ = slot === 0 ? 1.05 : 1.0;

        const partnerState: PartnerState = {
          id,
          slot,
          name,
          gender,
          appearance,
          x: startX,
          z: startZ,
          rotY: slot === 0 ? Math.PI - 0.18 : Math.PI + 0.18,
          pose: 'idle',
          bedSide: null,
          actionNonce: 0,
        };

        room.partners.set(id, { state: partnerState, token, socket: ws });
        socketMeta.set(ws, { code: room.code, partnerId: id });

        sendJson(ws, {
          type: 'room:joined',
          partnerId: id,
          token,
          snapshot: getRoomSnapshot(room),
        });

        broadcast(
          room,
          {
            type: 'partner:joined',
            partner: partnerState,
          },
          ws,
        );
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) {
        sendJson(ws, { type: 'error', message: 'Join a room first.' });
        return;
      }
      const room = rooms.get(meta.code);
      const me = room?.partners.get(meta.partnerId);
      if (!room || !me) {
        socketMeta.delete(ws);
        return;
      }

      switch (type) {
        case 'room:leave': {
          detachSocket(ws, true);
          sendJson(ws, { type: 'room:left' });
          break;
        }
        case 'partner:move': {
          me.state.x = clampCoord(msg.x, -4.45, 8.15, me.state.x);
          me.state.z = clampCoord(msg.z, -2.85, 3.15, me.state.z);
          me.state.rotY = clampCoord(msg.rotY, -Math.PI * 2, Math.PI * 2, me.state.rotY);
          const pose = typeof msg.pose === 'string' && VALID_POSES.has(msg.pose as AvatarPose) ? (msg.pose as AvatarPose) : 'idle';
          me.state.pose = pose;
          if (pose === 'cuddling') {
            me.state.bedSide = msg.bedSide === 'left' || msg.bedSide === 'right' ? msg.bedSide : me.state.slot === 0 ? 'left' : 'right';
          } else {
            me.state.bedSide = null;
          }
          broadcast(room, { type: 'partner:updated', partner: me.state }, ws);
          break;
        }
        case 'partner:customize': {
          const gender = sanitizeGender(msg.gender);
          me.state.name = sanitizeName(msg.name);
          me.state.gender = gender;
          me.state.appearance = sanitizeAppearance(msg.appearance, gender);
          broadcast(room, { type: 'partner:updated', partner: me.state });
          break;
        }
        case 'partner:pat': {
          const target = Array.from(room.partners.values()).find((p) => p.state.id !== me.state.id);
          const updatedPartners: PartnerState[] = [];
          if (target) {
            const bothStanding =
              me.state.pose !== 'cuddling' &&
              me.state.pose !== 'sitting' &&
              me.state.pose !== 'balloon' &&
              target.state.pose !== 'cuddling' &&
              target.state.pose !== 'sitting' &&
              target.state.pose !== 'balloon';

            if (bothStanding) {
              const rawDx = target.state.x - me.state.x;
              const rawDz = target.state.z - me.state.z;
              const dist = Math.hypot(rawDx, rawDz);
              // Step within cozy patting distance (0.64m apart)
              const dirX = dist > 0.01 ? rawDx / dist : 1;
              const dirZ = dist > 0.01 ? rawDz / dist : 0;
              const midX = (me.state.x + target.state.x) * 0.5;
              const midZ = (me.state.z + target.state.z) * 0.5;
              const desiredX = dist > 0.9 ? target.state.x - dirX * 0.64 : midX - dirX * 0.32;
              const desiredZ = dist > 0.9 ? target.state.z - dirZ * 0.64 : midZ - dirZ * 0.32;
              me.state.x = clampCoord(desiredX, -4.35, 8.05, me.state.x);
              me.state.z = clampCoord(desiredZ, -2.75, 3.05, me.state.z);
              if (dist <= 0.9) {
                target.state.x = clampCoord(midX + dirX * 0.32, -4.35, 8.05, target.state.x);
                target.state.z = clampCoord(midZ + dirZ * 0.32, -2.75, 3.05, target.state.z);
              }
            }

            // Force BOTH models to face directly toward each other!
            const fdx = target.state.x - me.state.x;
            const fdz = target.state.z - me.state.z;
            if (Math.hypot(fdx, fdz) > 0.001) {
              me.state.rotY = Math.atan2(fdx, fdz);
              target.state.rotY = Math.atan2(-fdx, -fdz);
            }
            target.state.actionNonce += 1;
            updatedPartners.push(me.state, target.state);
          } else {
            updatedPartners.push(me.state);
          }
          me.state.pose = 'patting';
          me.state.actionNonce += 1;
          broadcast(room, {
            type: 'interaction:pat',
            fromId: me.state.id,
            fromName: me.state.name,
            toId: target?.state.id ?? null,
            toName: target?.state.name ?? null,
            nonce: me.state.actionNonce,
            partners: updatedPartners,
          });
          break;
        }
        case 'partner:kiss': {
          const target = Array.from(room.partners.values()).find((p) => p.state.id !== me.state.id);
          const updatedPartners: PartnerState[] = [];
          if (target) {
            const bothStanding =
              me.state.pose !== 'cuddling' &&
              me.state.pose !== 'sitting' &&
              me.state.pose !== 'balloon' &&
              target.state.pose !== 'cuddling' &&
              target.state.pose !== 'sitting' &&
              target.state.pose !== 'balloon';

            if (bothStanding) {
              const rawDx = target.state.x - me.state.x;
              const rawDz = target.state.z - me.state.z;
              const dist = Math.hypot(rawDx, rawDz);
              const dirX = dist > 0.01 ? rawDx / dist : 1;
              const dirZ = dist > 0.01 ? rawDz / dist : 0;
              const centerX = dist > 1.2 ? target.state.x - dirX * 0.23 : (me.state.x + target.state.x) * 0.5;
              const centerZ = dist > 1.2 ? target.state.z - dirZ * 0.23 : (me.state.z + target.state.z) * 0.5;
              const safeCX = clampCoord(centerX, -4.1, 7.85, centerX);
              const safeCZ = clampCoord(centerZ, -2.55, 2.85, centerZ);
              me.state.x = safeCX - dirX * 0.23;
              me.state.z = safeCZ - dirZ * 0.23;
              target.state.x = safeCX + dirX * 0.23;
              target.state.z = safeCZ + dirZ * 0.23;
              me.state.pose = 'kissing';
              target.state.pose = 'kissing';
            }

            // Force BOTH models to face directly toward each other during the kiss!
            const fdx = target.state.x - me.state.x;
            const fdz = target.state.z - me.state.z;
            if (Math.hypot(fdx, fdz) > 0.001) {
              me.state.rotY = Math.atan2(fdx, fdz);
              target.state.rotY = Math.atan2(-fdx, -fdz);
            }
            target.state.actionNonce += 1;
            updatedPartners.push(me.state, target.state);
          } else {
            updatedPartners.push(me.state);
          }
          me.state.actionNonce += 1;
          broadcast(room, {
            type: 'interaction:kiss',
            fromId: me.state.id,
            fromName: me.state.name,
            toId: target?.state.id ?? null,
            toName: target?.state.name ?? null,
            nonce: me.state.actionNonce,
            partners: updatedPartners,
          });
          break;
        }
        case 'partner:hug': {
          const target = Array.from(room.partners.values()).find((p) => p.state.id !== me.state.id);
          const updatedPartners: PartnerState[] = [];
          if (target) {
            const bothStanding =
              me.state.pose !== 'cuddling' &&
              me.state.pose !== 'sitting' &&
              me.state.pose !== 'balloon' &&
              target.state.pose !== 'cuddling' &&
              target.state.pose !== 'sitting' &&
              target.state.pose !== 'balloon';

            if (bothStanding) {
              const rawDx = target.state.x - me.state.x;
              const rawDz = target.state.z - me.state.z;
              const dist = Math.hypot(rawDx, rawDz);
              const dirX = dist > 0.01 ? rawDx / dist : 1;
              const dirZ = dist > 0.01 ? rawDz / dist : 0;
              const centerX = dist > 1.2 ? target.state.x - dirX * 0.21 : (me.state.x + target.state.x) * 0.5;
              const centerZ = dist > 1.2 ? target.state.z - dirZ * 0.21 : (me.state.z + target.state.z) * 0.5;
              const safeCX = clampCoord(centerX, -4.1, 7.85, centerX);
              const safeCZ = clampCoord(centerZ, -2.55, 2.85, centerZ);
              me.state.x = safeCX - dirX * 0.21;
              me.state.z = safeCZ - dirZ * 0.21;
              target.state.x = safeCX + dirX * 0.21;
              target.state.z = safeCZ + dirZ * 0.21;
              me.state.pose = 'hugging';
              target.state.pose = 'hugging';
            }

            // Force BOTH models to face directly toward each other during the hug!
            const fdx = target.state.x - me.state.x;
            const fdz = target.state.z - me.state.z;
            if (Math.hypot(fdx, fdz) > 0.001) {
              me.state.rotY = Math.atan2(fdx, fdz);
              target.state.rotY = Math.atan2(-fdx, -fdz);
            }
            target.state.actionNonce += 1;
            updatedPartners.push(me.state, target.state);
          } else {
            updatedPartners.push(me.state);
          }
          me.state.actionNonce += 1;
          broadcast(room, {
            type: 'interaction:hug',
            fromId: me.state.id,
            fromName: me.state.name,
            toId: target?.state.id ?? null,
            toName: target?.state.name ?? null,
            nonce: me.state.actionNonce,
            partners: updatedPartners,
          });
          break;
        }
        case 'chat:send': {
          const rawText = typeof msg.text === 'string' ? msg.text : '';
          const cleaned = rawText.trim().replace(/\s+/g, ' ').slice(0, 220);
          if (!cleaned) break;
          const message: ChatMessage = {
            id: crypto.randomUUID(),
            senderId: me.state.id,
            senderName: me.state.name,
            text: cleaned,
            sentAt: Date.now(),
          };
          room.chat.push(message);
          if (room.chat.length > 80) {
            room.chat.splice(0, room.chat.length - 80);
          }
          broadcast(room, {
            type: 'chat:message',
            message,
          });
          break;
        }
        case 'partner:cuddle': {
          const active = Boolean(msg.active);
          if (active) {
            // Find an open side of the bed
            const other = Array.from(room.partners.values()).find((p) => p.state.id !== me.state.id);
            const otherSide = other?.state.pose === 'cuddling' ? other.state.bedSide : null;
            const side: 'left' | 'right' = otherSide === 'left' ? 'right' : otherSide === 'right' ? 'left' : me.state.slot === 0 ? 'left' : 'right';
            me.state.bedSide = side;
            me.state.pose = 'cuddling';
            me.state.x = side === 'left' ? -3.32 : -2.78;
            me.state.z = -1.48;
            me.state.rotY = 0;
            me.state.actionNonce += 1;
          } else {
            me.state.pose = 'idle';
            me.state.bedSide = null;
            me.state.x = me.state.slot === 0 ? -1.4 : -0.7;
            me.state.z = -0.35;
            me.state.rotY = 0.25;
          }
          broadcast(room, {
            type: 'partner:updated',
            partner: me.state,
            cuddleEvent: active ? me.state.name : null,
          });
          break;
        }
        case 'cat:pet': {
          const catId = msg.catId as CatId;
          if (!VALID_CAT_IDS.has(catId)) break;
          const cat = room.cats.find((c) => c.id === catId);
          if (!cat) break;
          cat.mood = 'happy';
          cat.purrNonce += 1;
          cat.lastPetBy = me.state.name;
          me.state.pose = 'petting';
          me.state.actionNonce += 1;
          broadcast(room, {
            type: 'cat:petted',
            cat,
            byId: me.state.id,
            byName: me.state.name,
          });
          break;
        }
        case 'room:lights': {
          room.lightsOn = Boolean(msg.lightsOn);
          broadcast(room, {
            type: 'room:lights',
            lightsOn: room.lightsOn,
            byName: me.state.name,
          });
          break;
        }
        case 'room:snow': {
          room.snowing = Boolean(msg.snowing);
          broadcast(room, {
            type: 'room:snow',
            snowing: room.snowing,
          });
          break;
        }
        case 'room:celebrate': {
          // Turn interior lights dim so the moon & heart fireworks dazzle!
          room.lightsOn = false;
          // Seat both partners cozily side-by-side on the balcony couch facing the moon & sky
          const seated: PartnerState[] = [];
          for (const p of room.partners.values()) {
            p.state.pose = 'sitting';
            p.state.bedSide = null;
            p.state.x = 7.04;
            p.state.z = p.state.slot === 0 ? -0.11 : 0.55;
            p.state.rotY = Math.PI * 0.54; // Facing +X slightly -Z directly toward the moon & fireworks!
            p.state.actionNonce += 1;
            seated.push(p.state);
          }
          broadcast(room, {
            type: 'celebration:start',
            byName: me.state.name,
            partners: seated,
            lightsOn: false,
            startedAt: Date.now(),
          });
          break;
        }
        case 'room:balloon': {
          const riders: PartnerState[] = [];
          for (const p of room.partners.values()) {
            p.state.pose = 'balloon';
            p.state.bedSide = null;
            p.state.actionNonce += 1;
            riders.push(p.state);
          }
          broadcast(room, {
            type: 'balloon:start',
            byName: me.state.name,
            partners: riders,
            startedAt: Date.now(),
          });
          break;
        }
        case 'room:balloon:exit': {
          const exited: PartnerState[] = [];
          for (const p of room.partners.values()) {
            if (p.state.pose === 'balloon') {
              p.state.pose = 'balcony';
              p.state.x = p.state.slot === 0 ? 6.25 : 6.25;
              p.state.z = p.state.slot === 0 ? 0.15 : 1.05;
              p.state.rotY = Math.PI * 0.54;
              p.state.actionNonce += 1;
            }
            exited.push(p.state);
          }
          broadcast(room, {
            type: 'balloon:exit',
            partners: exited,
          });
          break;
        }
        case 'partner:sit': {
          const active = Boolean(msg.active);
          if (active) {
            const other = Array.from(room.partners.values()).find((p) => p.state.id !== me.state.id);
            const otherOnBalcony = other?.state.pose === 'sitting' && other.state.x >= 5.0;
            const requested: CouchZone =
              msg.couch === 'balcony' || msg.couch === 'living'
                ? msg.couch
                : otherOnBalcony
                  ? 'balcony'
                  : 'living';

            me.state.pose = 'sitting';
            me.state.bedSide = null;
            if (requested === 'balcony') {
              me.state.x = 7.04;
              me.state.z = me.state.slot === 0 ? -0.11 : 0.55;
              me.state.rotY = Math.PI * 0.54;
            } else {
              me.state.x = me.state.slot === 0 ? 0.66 : 1.34;
              me.state.z = -2.35;
              me.state.rotY = 0;
            }
            me.state.actionNonce += 1;
            broadcast(room, {
              type: 'partner:updated',
              partner: me.state,
              sitEvent: { name: me.state.name, couch: requested },
            });
          } else {
            const wasBalcony = me.state.x >= 5.0;
            me.state.pose = wasBalcony ? 'balcony' : 'idle';
            me.state.bedSide = null;
            if (wasBalcony) {
              me.state.x = 7.62;
              me.state.z = me.state.slot === 0 ? -0.11 : 0.55;
              me.state.rotY = Math.PI * 0.54;
            } else {
              me.state.x = me.state.slot === 0 ? 0.66 : 1.34;
              me.state.z = -1.55;
              me.state.rotY = 0;
            }
            broadcast(room, {
              type: 'partner:updated',
              partner: me.state,
            });
          }
          break;
        }
        case 'couch:treat': {
          const treat = msg.treat as CouchTreat;
          if (!VALID_TREATS.has(treat)) break;
          const all = Array.from(room.partners.values());
          const updatedPartners: PartnerState[] = [];

          // Determine which couch the requester is seated on (default living sofa if standing)
          const couchZone: CouchZone = me.state.pose === 'sitting' && me.state.x >= 5.0 ? 'balcony' : 'living';
          const seatPartner = (p: ConnectedPartner) => {
            p.state.pose = 'sitting';
            p.state.bedSide = null;
            if (couchZone === 'balcony') {
              p.state.x = 7.04;
              p.state.z = p.state.slot === 0 ? -0.11 : 0.55;
              p.state.rotY = Math.PI * 0.54;
            } else {
              p.state.x = p.state.slot === 0 ? 0.66 : 1.34;
              p.state.z = -2.35;
              p.state.rotY = 0;
            }
            p.state.actionNonce += 1;
            updatedPartners.push(p.state);
          };

          if (me.state.pose !== 'sitting') {
            seatPartner(me);
          }

          const seatedGirl = all.find((p) => p.state.gender === 'girl' && p.state.pose === 'sitting');
          const boyPartner = all.find((p) => p.state.gender === 'boy');
          const isEating = treat === 'cake' || treat === 'pasta';
          const feedMode = Boolean(isEating && seatedGirl && boyPartner);

          // If a girl is sitting while eating, ensure the boy sits beside her on the couch to feed 1 bite!
          if (feedMode && boyPartner) {
            const boySameCouch =
              boyPartner.state.pose === 'sitting' &&
              (boyPartner.state.x >= 5.0 ? 'balcony' : 'living') === couchZone;
            if (!boySameCouch) {
              seatPartner(boyPartner);
            }
          }

          broadcast(room, {
            type: 'couch:treat',
            treat,
            byId: me.state.id,
            byName: me.state.name,
            feedMode,
            giverId: feedMode && boyPartner ? boyPartner.state.id : me.state.id,
            giverName: feedMode && boyPartner ? boyPartner.state.name : me.state.name,
            receiverId: feedMode && seatedGirl ? seatedGirl.state.id : null,
            receiverName: feedMode && seatedGirl ? seatedGirl.state.name : null,
            couchZone,
            partners: updatedPartners,
          });
          break;
        }
        default:
          break;
      }
    });

    ws.on('close', () => {
      detachSocket(ws, false);
    });

    ws.on('error', () => {
      detachSocket(ws, false);
    });
  });

  function detachSocket(ws: WebSocket, explicitLeave: boolean) {
    const meta = socketMeta.get(ws);
    if (!meta) return;
    socketMeta.delete(ws);

    const room = rooms.get(meta.code);
    if (!room) return;

    const partner = room.partners.get(meta.partnerId);
    if (!partner) return;

    const name = partner.state.name;
    room.partners.delete(meta.partnerId);

    broadcast(room, {
      type: 'partner:left',
      partnerId: meta.partnerId,
      name,
    });

    // Once BOTH partners leave (0 left in room), wipe all photos and room state!
    if (room.partners.size === 0) {
      scheduleCleanupIfEmpty(room, explicitLeave);
    }
  }

  // Mount Vite middleware in development, or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && fs.existsSync(path.resolve('dist'))) {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Noel Haven listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Noel Haven server:', err);
  process.exit(1);
});
