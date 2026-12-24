import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair,
  BedDouble,
  CakeSlice,
  Cat,
  ChevronDown,
  ChevronUp,
  CloudSnow,
  Coffee,
  Copy,
  Check,
  Flower2,
  Gift,
  Hand,
  Heart,
  Image as ImageIcon,
  Lightbulb,
  LightbulbOff,
  LogOut,
  MessageCircle,
  Minus,
  Moon,
  Plus,
  Smile,
  TreePine,
  UserCog,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ChatDrawer } from './components/ChatDrawer.tsx';
import { CustomizeDrawer } from './components/CustomizeDrawer.tsx';
import { FramesDrawer } from './components/FramesDrawer.tsx';
import { LobbyOverlay } from './components/LobbyOverlay.tsx';
import { MobileJoystick } from './components/MobileJoystick.tsx';
import { RoomEngine, type CameraPreset } from './scene/RoomEngine.ts';
import { cozySound } from './scene/sound.ts';
import type {
  AvatarAppearance,
  AvatarPose,
  CatId,
  ChatMessage,
  CouchTreat,
  CouchZone,
  FrameId,
  Gender,
  NoticeEvent,
  PartnerState,
  RoomSnapshot,
  WallFrameState,
} from './shared/types.ts';

function readInitialRoomCode(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<RoomEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef<string | null>(null);
  const myIdRef = useRef<string | null>(null);
  const roomRef = useRef<RoomSnapshot | null>(null);
  const noticeIdRef = useRef(1);
  const nextCatIdxRef = useRef(0);

  const [initialRoomCode] = useState<string>(() => readInitialRoomCode());
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [framesOpen, setFramesOpen] = useState(false);
  const [activeFrameId, setActiveFrameId] = useState<FrameId | null>('sofa');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const [copiedLink, setCopiedLink] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [notice, setNotice] = useState<NoticeEvent | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>('tpp');
  const [celebrationPhase, setCelebrationPhase] = useState<'fireworks' | 'happyChristmas' | 'iLoveYou' | null>(null);
  const [balloonState, setBalloonState] = useState<{
    phase: 'riding' | 'received';
    giverName: string;
    receiverName: string;
  } | null>(null);
  const [treatBanner, setTreatBanner] = useState<{
    phase: 'feeding' | 'boyEating' | 'coffee' | 'soloEating';
    treat: CouchTreat;
    giverName: string;
    receiverName: string | null;
  } | null>(null);
  const [isMobileOrTouch, setIsMobileOrTouch] = useState(false);

  roomRef.current = room;
  myIdRef.current = myId;

  useEffect(() => {
    const coarseMq = window.matchMedia('(pointer: coarse)');
    const widthMq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobileOrTouch(coarseMq.matches || widthMq.matches);
    update();
    coarseMq.addEventListener('change', update);
    widthMq.addEventListener('change', update);
    return () => {
      coarseMq.removeEventListener('change', update);
      widthMq.removeEventListener('change', update);
    };
  }, []);

  const handleJoystickChange = useCallback((strafe: number, forward: number) => {
    engineRef.current?.setJoystickInput(strafe, forward);
  }, []);

  const pushNotice = useCallback((text: string, kind: 'info' | 'warm' = 'info') => {
    const id = noticeIdRef.current++;
    setNotice({ id, text, kind });
    window.setTimeout(() => {
      setNotice((prev) => (prev && prev.id === id ? null : prev));
    }, 3200);
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const handleToggleCuddle = useCallback(() => {
    const curRoom = roomRef.current;
    const curId = myIdRef.current;
    if (!curRoom || !curId) return;
    const me = curRoom.partners.find((p) => p.id === curId);
    if (!me) return;
    const nextActive = me.pose !== 'cuddling';
    sendWs({ type: 'partner:cuddle', active: nextActive });
    if (nextActive) {
      cozySound.playCuddleChord();
      engineRef.current?.setCameraPreset('bed');
      setActivePreset('bed');
    } else {
      engineRef.current?.setCameraPreset('tpp');
      setActivePreset('tpp');
    }
  }, [sendWs]);

  const handleToggleSit = useCallback(
    (couch?: CouchZone) => {
      const curRoom = roomRef.current;
      const curId = myIdRef.current;
      if (!curRoom || !curId) return;
      const me = curRoom.partners.find((p) => p.id === curId);
      if (!me) return;
      const alreadySittingOnSame =
        me.pose === 'sitting' && (!couch || (me.x >= 5.0 ? 'balcony' : 'living') === couch);
      const nextActive = !alreadySittingOnSame;
      sendWs({ type: 'partner:sit', active: nextActive, couch });
      if (nextActive) {
        const other = curRoom.partners.find((p) => p.id !== curId);
        const zone: CouchZone =
          couch ?? (other?.pose === 'sitting' && other.x >= 5.0 ? 'balcony' : 'living');
        engineRef.current?.focusCouch(zone);
        setActivePreset(zone === 'balcony' ? 'balcony' : 'living');
        setCelebrationPhase(null);
        setBalloonState(null);
      } else {
        engineRef.current?.stopCouchTreat();
        setTreatBanner(null);
        engineRef.current?.setCameraPreset('tpp');
        setActivePreset('tpp');
      }
    },
    [sendWs],
  );

  const handleCouchTreat = useCallback(
    (treat: CouchTreat) => {
      if (!roomRef.current) return;
      setFramesOpen(false);
      setCustomizeOpen(false);
      sendWs({ type: 'couch:treat', treat });
    },
    [sendWs],
  );

  const handlePetCat = useCallback(
    (catId?: CatId) => {
      const targetId: CatId = catId ?? (nextCatIdxRef.current++ % 2 === 0 ? 'mochi' : 'luna');
      const livePos = engineRef.current?.getCatPosition(targetId);
      const curRoom = roomRef.current;
      const cat = livePos ?? curRoom?.cats.find((c) => c.id === targetId);
      if (cat) {
        engineRef.current?.walkMyAvatarTo(cat.x + (targetId === 'mochi' ? 0.52 : -0.52), cat.z + 0.35);
      }
      sendWs({ type: 'cat:pet', catId: targetId });
      cozySound.playCatPurr();
    },
    [sendWs],
  );

  const handlePatPartner = useCallback(() => {
    const curRoom = roomRef.current;
    const curId = myIdRef.current;
    if (!curRoom || !curId) return;
    const other = curRoom.partners.find((p) => p.id !== curId);
    if (!other) {
      pushNotice('Share the room link so your partner can join and pat each other.', 'info');
      return;
    }
    sendWs({ type: 'partner:pat' });
    cozySound.playPatChime();
  }, [pushNotice, sendWs]);

  const handleKissPartner = useCallback(() => {
    const curRoom = roomRef.current;
    const curId = myIdRef.current;
    if (!curRoom || !curId) return;
    const other = curRoom.partners.find((p) => p.id !== curId);
    if (!other) {
      pushNotice('Share the room link so your partner can join for a kiss.', 'info');
      return;
    }
    sendWs({ type: 'partner:kiss' });
    cozySound.playKissSound();
  }, [pushNotice, sendWs]);

  const handleHugPartner = useCallback(() => {
    const curRoom = roomRef.current;
    const curId = myIdRef.current;
    if (!curRoom || !curId) return;
    const other = curRoom.partners.find((p) => p.id !== curId);
    if (!other) {
      pushNotice('Share the room link so your partner can join for a hug.', 'info');
      return;
    }
    sendWs({ type: 'partner:hug' });
    cozySound.playHugSound();
  }, [pushNotice, sendWs]);

  const handleSendChat = useCallback(
    (text: string) => {
      sendWs({ type: 'chat:send', text });
    },
    [sendWs],
  );

  const handleToggleChat = useCallback(() => {
    setChatOpen((prev) => {
      const next = !prev;
      if (next) setUnreadChat(0);
      return next;
    });
  }, []);

  // Mount Three.js RoomEngine once in isolated ref container
  useEffect(() => {
    if (!canvasMountRef.current) return;
    const engine = new RoomEngine(canvasMountRef.current, {
      onMove: (x: number, z: number, rotY: number, pose: AvatarPose) => {
        sendWs({ type: 'partner:move', x, z, rotY, pose });
      },
      onFrameClick: (frameId: FrameId) => {
        setActiveFrameId(frameId);
        setFramesOpen(true);
      },
      onCatClick: (catId: CatId) => {
        handlePetCat(catId);
      },
      onPartnerClick: () => {
        handlePatPartner();
      },
      onBedClick: () => {
        handleToggleCuddle();
      },
      onSofaClick: (couch) => {
        handleToggleSit(couch);
      },
      onCelebrationPhase: (phase) => {
        if (phase === 'done') {
          setCelebrationPhase(null);
          return;
        }
        setCelebrationPhase(phase);
        if (phase === 'iLoveYou') {
          cozySound.playLoveFinale();
        }
      },
      onBalloonPhase: (phase, info) => {
        if (phase === 'done') {
          setBalloonState(null);
          return;
        }
        setBalloonState({
          phase,
          giverName: info?.giverName || 'Partner',
          receiverName: info?.receiverName || 'Partner',
        });
        if (phase === 'received') {
          cozySound.playLoveFinale();
        }
      },
      onTreatPhase: (phase, info) => {
        if (phase === 'done' || !info) {
          setTreatBanner(null);
          return;
        }
        setTreatBanner({
          phase,
          treat: info.treat,
          giverName: info.giverName,
          receiverName: info.receiverName,
        });
        if (phase === 'coffee') {
          cozySound.playCoffeeSip();
        } else {
          cozySound.playCozyBite();
        }
      },
      onFireworkBurst: (pitchOffset) => {
        cozySound.playFireworkPop(pitchOffset);
      },
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handlePatPartner, handlePetCat, handleToggleCuddle, handleToggleSit, sendWs]);

  // Keyboard shortcut H to toggle Cinema/Zen HUD dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Ensure WebSocket closes cleanly on unmount or tab close
  useEffect(() => {
    const onUnload = () => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'room:leave' }));
        ws.close();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const connectAndEnter = useCallback(
    (payload: {
      mode: 'create' | 'join';
      code: string;
      name: string;
      gender: Gender;
      appearance: AvatarAppearance;
    }) => {
      setLobbyError(null);
      setConnecting(true);

      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: payload.mode === 'create' ? 'room:create' : 'room:join',
            code: payload.code,
            name: payload.name,
            gender: payload.gender,
            appearance: payload.appearance,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        const type = String(msg.type || '');

        if (type === 'error') {
          setConnecting(false);
          setLobbyError(String(msg.message || 'Could not enter room.'));
          return;
        }

        if (type === 'room:joined') {
          const snapshot = msg.snapshot as RoomSnapshot;
          const id = String(msg.partnerId);
          tokenRef.current = String(msg.token);
          setConnecting(false);
          setMyId(id);
          setRoom(snapshot);
          engineRef.current?.setLobbyMode(false);
          engineRef.current?.applyRoomSnapshot(snapshot, id);

          // Update URL query cleanly so user can copy/share
          const nextUrl = `${window.location.pathname}?room=${snapshot.code}`;
          window.history.replaceState({}, '', nextUrl);
          pushNotice(
            payload.mode === 'create'
              ? `Room ${snapshot.code} created — share the link for your partner.`
              : `Welcome to room ${snapshot.code}.`,
            'warm',
          );
          return;
        }

        if (type === 'partner:joined') {
          const partner = msg.partner as PartnerState;
          setRoom((prev) => {
            if (!prev) return prev;
            if (prev.partners.some((p) => p.id === partner.id)) return prev;
            return { ...prev, partners: [...prev.partners, partner] };
          });
          engineRef.current?.upsertPartner(partner);
          pushNotice(`${partner.name} joined the room.`, 'warm');
          cozySound.playPatChime();
          return;
        }

        if (type === 'partner:updated') {
          const partner = msg.partner as PartnerState;
          setRoom((prev) => {
            if (!prev) return prev;
            const nextPartners = prev.partners.map((p) => (p.id === partner.id ? partner : p));
            return { ...prev, partners: nextPartners };
          });
          engineRef.current?.upsertPartner(partner);
          if (typeof msg.cuddleEvent === 'string' && msg.cuddleEvent) {
            pushNotice(`${msg.cuddleEvent} climbed into bed to cuddle.`, 'warm');
            if (partner.id !== myIdRef.current) cozySound.playCuddleChord();
          }
          if (msg.sitEvent && typeof msg.sitEvent === 'object') {
            const ev = msg.sitEvent as { name?: string; couch?: CouchZone };
            if (ev.name) {
              pushNotice(
                ev.couch === 'balcony'
                  ? `${ev.name} sat on the balcony couch.`
                  : `${ev.name} sat down on the couch.`,
                'warm',
              );
            }
          }
          return;
        }

        if (type === 'partner:left') {
          const partnerId = String(msg.partnerId);
          const name = String(msg.name || 'Your partner');
          setRoom((prev) => {
            if (!prev) return prev;
            return { ...prev, partners: prev.partners.filter((p) => p.id !== partnerId) };
          });
          engineRef.current?.removePartner(partnerId);
          pushNotice(`${name} left the room.`, 'info');
          return;
        }

        if (type === 'interaction:pat') {
          const fromId = String(msg.fromId);
          const toId = msg.toId ? String(msg.toId) : null;
          const fromName = String(msg.fromName || 'Partner');
          const toName = msg.toName ? String(msg.toName) : null;
          const updated = Array.isArray(msg.partners) ? (msg.partners as PartnerState[]) : undefined;
          if (updated && updated.length > 0) {
            setRoom((prev) => {
              if (!prev) return prev;
              const byId = new Map(prev.partners.map((p) => [p.id, p]));
              for (const u of updated) byId.set(u.id, u);
              return { ...prev, partners: Array.from(byId.values()) };
            });
          }
          engineRef.current?.triggerPatEffect(fromId, toId, updated);
          if (fromId !== myIdRef.current) cozySound.playPatChime();
          pushNotice(toName ? `${fromName} gently patted ${toName}.` : `${fromName} waved warmly.`, 'warm');
          return;
        }

        if (type === 'interaction:kiss') {
          const fromId = String(msg.fromId);
          const toId = msg.toId ? String(msg.toId) : null;
          const fromName = String(msg.fromName || 'Partner');
          const toName = msg.toName ? String(msg.toName) : null;
          const updated = Array.isArray(msg.partners) ? (msg.partners as PartnerState[]) : undefined;
          if (updated && updated.length > 0) {
            setRoom((prev) => {
              if (!prev) return prev;
              const byId = new Map(prev.partners.map((p) => [p.id, p]));
              for (const u of updated) byId.set(u.id, u);
              return { ...prev, partners: Array.from(byId.values()) };
            });
          }
          engineRef.current?.triggerKissEffect(fromId, toId, updated);
          if (fromId !== myIdRef.current) cozySound.playKissSound();
          pushNotice(toName ? `${fromName} kissed ${toName}.` : `${fromName} sent a kiss.`, 'warm');
          return;
        }

        if (type === 'interaction:hug') {
          const fromId = String(msg.fromId);
          const toId = msg.toId ? String(msg.toId) : null;
          const fromName = String(msg.fromName || 'Partner');
          const toName = msg.toName ? String(msg.toName) : null;
          const updated = Array.isArray(msg.partners) ? (msg.partners as PartnerState[]) : undefined;
          if (updated && updated.length > 0) {
            setRoom((prev) => {
              if (!prev) return prev;
              const byId = new Map(prev.partners.map((p) => [p.id, p]));
              for (const u of updated) byId.set(u.id, u);
              return { ...prev, partners: Array.from(byId.values()) };
            });
          }
          engineRef.current?.triggerHugEffect(fromId, toId, updated);
          if (fromId !== myIdRef.current) cozySound.playHugSound();
          pushNotice(toName ? `${fromName} hugged ${toName} warmly.` : `${fromName} opened their arms.`, 'warm');
          return;
        }

        if (type === 'chat:message') {
          const message = msg.message as ChatMessage;
          if (!message) return;
          setRoom((prev) => {
            if (!prev) return prev;
            const nextChat = [...(prev.chat || []), message].slice(-80);
            return { ...prev, chat: nextChat };
          });
          if (!chatOpenRef.current && message.senderId !== myIdRef.current) {
            setUnreadChat((c) => c + 1);
            cozySound.playPatChime();
            pushNotice(`${message.senderName}: ${message.text}`, 'info');
          }
          return;
        }

        if (type === 'cat:petted') {
          const cat = msg.cat as RoomSnapshot['cats'][number];
          const byName = String(msg.byName || 'Someone');
          setRoom((prev) => {
            if (!prev) return prev;
            return { ...prev, cats: prev.cats.map((c) => (c.id === cat.id ? cat : c)) };
          });
          engineRef.current?.updateCatState(cat, true);
          if (msg.byId !== myIdRef.current) cozySound.playCatPurr();
          pushNotice(`${byName} petted ${cat.name}.`, 'warm');
          return;
        }

        if (type === 'room:lights') {
          const on = Boolean(msg.lightsOn);
          setRoom((prev) => (prev ? { ...prev, lightsOn: on } : prev));
          engineRef.current?.setLightsOn(on);
          cozySound.playLightSwitch(on);
          pushNotice(on ? 'Room lights turned on.' : 'Lights off — enjoy the Christmas tree glow.', 'info');
          return;
        }

        if (type === 'room:snow') {
          const snowing = Boolean(msg.snowing);
          setRoom((prev) => (prev ? { ...prev, snowing } : prev));
          engineRef.current?.setSnowing(snowing);
          return;
        }

        if (type === 'frame:updated') {
          const frame = msg.frame as WallFrameState;
          const by = String(msg.by || 'Partner');
          setRoom((prev) => {
            if (!prev) return prev;
            return { ...prev, frames: prev.frames.map((f) => (f.id === frame.id ? frame : f)) };
          });
          engineRef.current?.updateFrame(frame);
          cozySound.playPhotoHang();
          pushNotice(
            frame.imageDataUrl ? `${by} hung a new photo in ${frame.label}.` : `${by} cleared ${frame.label}.`,
            'info',
          );
          return;
        }

        if (type === 'celebration:start') {
          const nextPartners = Array.isArray(msg.partners) ? (msg.partners as PartnerState[]) : null;
          const byName = String(msg.byName || 'Someone');
          setRoom((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              lightsOn: false,
              partners: nextPartners ?? prev.partners,
            };
          });
          if (nextPartners) {
            for (const p of nextPartners) {
              engineRef.current?.upsertPartner(p);
            }
          }
          engineRef.current?.setLightsOn(false);
          engineRef.current?.startCelebration();
          setActivePreset('balcony');
          setCelebrationPhase('fireworks');
          setBalloonState(null);
          pushNotice(`${byName} started the Christmas celebration on the balcony.`, 'warm');
          return;
        }

        if (type === 'balloon:start') {
          const nextPartners = Array.isArray(msg.partners) ? (msg.partners as PartnerState[]) : null;
          const byName = String(msg.byName || 'Someone');
          setRoom((prev) => {
            if (!prev) return prev;
            return { ...prev, partners: nextPartners ?? prev.partners };
          });
          if (nextPartners) {
            for (const p of nextPartners) {
              engineRef.current?.upsertPartner(p);
            }
          }
          setCelebrationPhase(null);
          setActivePreset('balcony');
          engineRef.current?.startBalloonRide();
          pushNotice(`${byName} lifted you both into the hot air balloon.`, 'warm');
          return;
        }

        if (type === 'balloon:exit') {
          const nextPartners = Array.isArray(msg.partners) ? (msg.partners as PartnerState[]) : null;
          setRoom((prev) => {
            if (!prev) return prev;
            return { ...prev, partners: nextPartners ?? prev.partners };
          });
          if (nextPartners) {
            for (const p of nextPartners) {
              engineRef.current?.upsertPartner(p);
            }
          }
          setBalloonState(null);
          engineRef.current?.stopBalloonRide();
          setActivePreset('tpp');
          return;
        }

        if (type === 'couch:treat') {
          const updated = Array.isArray(msg.partners) ? (msg.partners as PartnerState[]) : null;
          if (updated && updated.length > 0) {
            setRoom((prev) => {
              if (!prev) return prev;
              const byId = new Map(prev.partners.map((p) => [p.id, p]));
              for (const u of updated) byId.set(u.id, u);
              return { ...prev, partners: Array.from(byId.values()) };
            });
            for (const u of updated) engineRef.current?.upsertPartner(u);
          }
          const treat = (msg.treat as CouchTreat) || 'coffee';
          const couchZone: CouchZone = msg.couchZone === 'balcony' ? 'balcony' : 'living';
          setCelebrationPhase(null);
          setBalloonState(null);
          setActivePreset(couchZone === 'balcony' ? 'balcony' : 'living');
          engineRef.current?.startCouchTreat({
            treat,
            feedMode: Boolean(msg.feedMode),
            giverId: String(msg.giverId || ''),
            giverName: String(msg.giverName || 'Partner'),
            receiverId: msg.receiverId ? String(msg.receiverId) : null,
            receiverName: msg.receiverName ? String(msg.receiverName) : null,
            couchZone,
          });
          return;
        }

        if (type === 'room:left') {
          resetToLobby();
        }
      };

      ws.onerror = () => {
        setConnecting(false);
        setLobbyError('Connection interrupted. Please try again.');
      };

      ws.onclose = () => {
        setConnecting(false);
      };
    },
    [pushNotice],
  );

  const resetToLobby = () => {
    tokenRef.current = null;
    setRoom(null);
    setMyId(null);
    setFramesOpen(false);
    setCustomizeOpen(false);
    setChatOpen(false);
    setUnreadChat(0);
    setCelebrationPhase(null);
    setBalloonState(null);
    setTreatBanner(null);
    setNotice(null);
    engineRef.current?.setLobbyMode(true);
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleLeave = () => {
    sendWs({ type: 'room:leave' });
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    resetToLobby();
  };

  const handleCopyLink = async () => {
    if (!room) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      pushNotice(`Copied invite link for room ${room.code}.`, 'info');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      pushNotice(`Room code: ${room.code}`, 'info');
    }
  };

  const handleUploadFrame = async (frameId: FrameId, imageDataUrl: string | null) => {
    if (!room || !tokenRef.current) return;
    const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}/frames/${encodeURIComponent(frameId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenRef.current}`,
      },
      body: JSON.stringify({ imageDataUrl }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Could not update frame.');
    }
  };

  const handleCustomizeSave = (name: string, gender: Gender, appearance: AvatarAppearance) => {
    sendWs({ type: 'partner:customize', name, gender, appearance });
  };

  const handleSelectPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    setCelebrationPhase(null);
    setBalloonState(null);
    setTreatBanner(null);
    if (preset === 'balcony') {
      engineRef.current?.goToBalcony();
    } else {
      engineRef.current?.setCameraPreset(preset);
    }
  };

  const handleCelebrateChristmas = () => {
    if (!room) return;
    setFramesOpen(false);
    setCustomizeOpen(false);
    setBalloonState(null);
    setTreatBanner(null);
    sendWs({ type: 'room:celebrate' });
  };

  const handleHotAirBalloon = () => {
    if (!room) return;
    setFramesOpen(false);
    setCustomizeOpen(false);
    setTreatBanner(null);
    if (balloonState) {
      sendWs({ type: 'room:balloon:exit' });
    } else {
      sendWs({ type: 'room:balloon' });
    }
  };

  const handleCloseCelebration = () => {
    setCelebrationPhase(null);
    engineRef.current?.stopCelebration();
    setActivePreset('tpp');
  };

  const handleToggleLights = () => {
    if (!room) return;
    sendWs({ type: 'room:lights', lightsOn: !room.lightsOn });
  };

  const handleToggleSnow = () => {
    if (!room) return;
    sendWs({ type: 'room:snow', snowing: !room.snowing });
  };

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    cozySound.setEnabled(next);
  };

  const me = useMemo(() => room?.partners.find((p) => p.id === myId) ?? null, [room, myId]);
  const isCuddling = me?.pose === 'cuddling';
  const isSitting = me?.pose === 'sitting';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0c1224] select-none">
      {/* Isolated Full-Viewport 3D WebGL Canvas */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c1224]/90 text-[#f4efe6] text-sm">
          Graphics context paused — restoring your room...
        </div>
      )}

      {/* Create / Join Room Lobby */}
      {!room && (
        <LobbyOverlay
          initialRoomCode={initialRoomCode}
          error={lobbyError}
          connecting={connecting}
          onSubmit={connectAndEnter}
        />
      )}

      {/* In-Room Minimal Top-Left Bar (Unobstructed Center Viewport!) */}
      {room && (
        <header className="fixed top-4 left-4 right-4 z-10 flex items-center justify-between gap-4 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-3 sm:gap-4 rounded-xl bg-[#16131c]/88 border border-[#f4efe6]/12 px-4 py-2.5">
            <span className="font-display text-lg font-semibold text-[#f4efe6] whitespace-nowrap shrink-0">
              Noel Haven
            </span>
            <span className="text-[#f4efe6]/25 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-[#d6cec0] tabular-nums whitespace-nowrap shrink-0">
              Room {room.code}
            </span>
            <span className="text-[#f4efe6]/25" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-[#b7afa3] tabular-nums whitespace-nowrap shrink-0">
              {room.partners.length}/2
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#16131c]/88 hover:bg-[#231f2d] border border-[#f4efe6]/12 text-xs font-medium text-[#f4efe6] transition-colors whitespace-nowrap shrink-0"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#8ed1a8]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Copied' : 'Copy Link'}
            </button>
            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#16131c]/88 hover:bg-[#3b2026] border border-[#f4efe6]/12 text-xs font-medium text-[#f4efe6] transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave
            </button>
          </div>
        </header>
      )}

      {/* Subtle Transient Toast */}
      {room && notice && !celebrationPhase && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
          <div
            className={`px-4 py-2 rounded-lg text-xs font-medium border whitespace-nowrap ${
              notice.kind === 'warm'
                ? 'bg-[#2a1d24]/92 border-[#dfa968]/35 text-[#f7ead8]'
                : 'bg-[#16131c]/90 border-[#f4efe6]/14 text-[#e5ddd0]'
            }`}
          >
            {notice.text}
          </div>
        </div>
      )}

      {/* Christmas Celebration Finale Messages (Merry Christmas -> I Love You) */}
      {room && (celebrationPhase === 'happyChristmas' || celebrationPhase === 'iLoveYou') && (
        <div className="fixed inset-x-0 top-24 sm:top-28 z-20 flex flex-col items-center pointer-events-none px-4 text-center">
          {celebrationPhase === 'happyChristmas' ? (
            <h2 className="font-display text-4xl sm:text-6xl font-semibold tracking-tight text-[#fff2cf] [text-shadow:0_2px_18px_rgba(255,201,102,0.72),0_1px_4px_rgba(0,0,0,0.85)] animate-[fadeIn_0.8s_ease-out]">
              Merry Christmas
            </h2>
          ) : (
            <div className="flex flex-col items-center gap-3 animate-[fadeIn_0.9s_ease-out]">
              <div className="flex items-center gap-2.5 text-[#ff9ec4]">
                <Heart className="w-5 h-5 fill-[#b799dc] text-[#b799dc]" />
                <Heart className="w-6 h-6 fill-[#ec8fb2] text-[#ec8fb2]" />
                <Heart className="w-5 h-5 fill-[#b799dc] text-[#b799dc]" />
              </div>
              <h2 className="font-display text-5xl sm:text-7xl font-semibold tracking-tight text-[#ffe5f1] [text-shadow:0_2px_22px_rgba(236,143,178,0.82),0_2px_12px_rgba(183,153,220,0.65),0_1px_4px_rgba(0,0,0,0.88)]">
                I Love You
              </h2>
              <div className="pointer-events-auto mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCelebrateChristmas}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#ec8fb2] text-[#1f121b] text-xs font-semibold hover:bg-[#f2a6c4] transition-colors whitespace-nowrap"
                >
                  <Gift className="w-3.5 h-3.5" />
                  Watch Again
                </button>
                <button
                  type="button"
                  onClick={handleCloseCelebration}
                  className="px-4 py-2 rounded-lg bg-[#16131c]/88 border border-[#f4efe6]/18 text-[#f4efe6] text-xs font-medium hover:bg-[#241f2e] transition-colors whitespace-nowrap"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      {room && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[96vw]">
          {/* Cozy Couch Treat Options (available right after sitting on the couch!) */}
          {isSitting && !balloonState && (
            <div className="mb-2 flex items-center gap-1.5 rounded-xl bg-[#16131c]/92 border border-[#b799dc]/35 px-2 py-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => handleCouchTreat('coffee')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  treatBanner?.treat === 'coffee'
                    ? 'bg-[#dfa968] text-[#1a1310]'
                    : 'text-[#f4e7d4] hover:bg-[#dfa968]/20'
                }`}
              >
                <Coffee className="w-3.5 h-3.5" />
                Drink Coffee
              </button>
              <button
                type="button"
                onClick={() => handleCouchTreat('cake')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  treatBanner?.treat === 'cake'
                    ? 'bg-[#ec8fb2] text-[#1d111a]'
                    : 'text-[#fde6f0] hover:bg-[#ec8fb2]/20'
                }`}
              >
                <CakeSlice className="w-3.5 h-3.5" />
                Eat Cake
              </button>
              <button
                type="button"
                onClick={() => handleCouchTreat('pasta')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  treatBanner?.treat === 'pasta'
                    ? 'bg-[#b799dc] text-[#17121e]'
                    : 'text-[#efe5fa] hover:bg-[#b799dc]/22'
                }`}
              >
                <UtensilsCrossed className="w-3.5 h-3.5" />
                Eat Pasta
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setDockOpen((prev) => !prev)}
            className="mb-1.5 inline-flex items-center gap-1 px-3 py-1 rounded-t-lg bg-[#16131c]/88 border border-b-0 border-[#f4efe6]/12 text-[11px] font-medium text-[#c9c0b3] hover:text-[#f4efe6] transition-colors whitespace-nowrap"
          >
            {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            {dockOpen ? 'Hide Controls' : 'Show Controls'}
          </button>

          {dockOpen && (
            <div className="noel-scroll overflow-x-auto max-w-[96vw] rounded-2xl bg-[#16131c]/92 border border-[#f4efe6]/14 px-2.5 py-2 shadow-2xl">
              <div className="flex items-center gap-1.5 w-max">
                {/* Camera Presets */}
                <button
                  type="button"
                  onClick={() => handleSelectPreset('tpp')}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activePreset === 'tpp'
                      ? 'bg-[#b799dc] text-[#17121e]'
                      : 'text-[#c4bbb0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/8'
                  }`}
                >
                  TPP
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPreset('overview')}
                  className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activePreset === 'overview'
                      ? 'bg-[#f4efe6]/15 text-[#f4efe6]'
                      : 'text-[#c4bbb0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/8'
                  }`}
                >
                  Room
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPreset('tree')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activePreset === 'tree'
                      ? 'bg-[#f4efe6]/15 text-[#f4efe6]'
                      : 'text-[#c4bbb0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/8'
                  }`}
                >
                  <TreePine className="w-3.5 h-3.5" />
                  Tree
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectPreset('balcony')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activePreset === 'balcony'
                      ? 'bg-[#f4efe6]/15 text-[#f4efe6]'
                      : 'text-[#c4bbb0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/8'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Balcony
                </button>

                <div className="w-px h-6 bg-[#f4efe6]/12 mx-1 shrink-0" aria-hidden="true" />

                {/* Cozy Partner & Pet Actions */}
                <button
                  type="button"
                  onClick={() => handleToggleSit()}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isSitting
                      ? 'bg-[#b799dc] text-[#17121e]'
                      : 'bg-[#b799dc]/18 text-[#efe5fa] hover:bg-[#b799dc]/30'
                  }`}
                >
                  <Armchair className="w-3.5 h-3.5" />
                  {isSitting ? 'Stand Up' : 'Couch'}
                </button>
                <button
                  type="button"
                  onClick={handleToggleCuddle}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isCuddling
                      ? 'bg-[#b84757] text-[#fff8f5]'
                      : 'bg-[#dfa968]/18 text-[#f4d7ae] hover:bg-[#dfa968]/28'
                  }`}
                >
                  {isCuddling ? <Heart className="w-3.5 h-3.5" /> : <BedDouble className="w-3.5 h-3.5" />}
                  {isCuddling ? 'Get Up' : 'Cuddle'}
                </button>
                <button
                  type="button"
                  onClick={handlePatPartner}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors whitespace-nowrap shrink-0"
                >
                  <Hand className="w-3.5 h-3.5" />
                  Pat
                </button>
                <button
                  type="button"
                  onClick={handleKissPartner}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#ec8fb2]/22 text-[#ffe5f1] hover:bg-[#ec8fb2]/35 border border-[#ec8fb2]/30 transition-colors whitespace-nowrap shrink-0"
                >
                  <Heart className="w-3.5 h-3.5 fill-[#ec8fb2] text-[#ec8fb2]" />
                  Kiss
                </button>
                <button
                  type="button"
                  onClick={handleHugPartner}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#b799dc]/22 text-[#f1e6fc] hover:bg-[#b799dc]/35 border border-[#b799dc]/30 transition-colors whitespace-nowrap shrink-0"
                >
                  <Smile className="w-3.5 h-3.5" />
                  Hug
                </button>
                <button
                  type="button"
                  onClick={handleToggleChat}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    chatOpen
                      ? 'bg-[#b799dc] text-[#17121e]'
                      : 'text-[#f4efe6] hover:bg-[#f4efe6]/10'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Chat
                  {unreadChat > 0 && !chatOpen && (
                    <span className="ml-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#ec8fb2] text-[#1d111a] text-[10px] font-bold">
                      {unreadChat}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handlePetCat()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors whitespace-nowrap shrink-0"
                >
                  <Cat className="w-3.5 h-3.5" />
                  Pet Cat
                </button>
                <button
                  type="button"
                  onClick={() => setFramesOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors whitespace-nowrap shrink-0"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Frames
                </button>
                <button
                  type="button"
                  onClick={handleCelebrateChristmas}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    celebrationPhase
                      ? 'bg-[#ec8fb2] text-[#1d111a]'
                      : 'bg-gradient-to-r from-[#b799dc]/28 to-[#ec8fb2]/28 text-[#fde8f1] border border-[#ec8fb2]/35 hover:from-[#b799dc]/42 hover:to-[#ec8fb2]/42'
                  }`}
                >
                  <Gift className="w-3.5 h-3.5" />
                  Celebrate Christmas
                </button>
                <button
                  type="button"
                  onClick={handleHotAirBalloon}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    balloonState
                      ? 'bg-[#b799dc] text-[#191220]'
                      : 'bg-[#b799dc]/20 text-[#f1e6fc] border border-[#b799dc]/35 hover:bg-[#b799dc]/35'
                  }`}
                >
                  <Flower2 className="w-3.5 h-3.5" />
                  {balloonState ? 'Exit Balloon' : 'Hot Air Balloon'}
                </button>

                <div className="w-px h-6 bg-[#f4efe6]/12 mx-1 shrink-0" aria-hidden="true" />

                {/* Ambience & Avatar */}
                <button
                  type="button"
                  onClick={handleToggleLights}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    room.lightsOn
                      ? 'text-[#f4efe6] hover:bg-[#f4efe6]/10'
                      : 'bg-[#dfa968] text-[#17131d] hover:bg-[#e8b87d]'
                  }`}
                >
                  {room.lightsOn ? (
                    <>
                      <LightbulbOff className="w-3.5 h-3.5" />
                      Lights Off
                    </>
                  ) : (
                    <>
                      <Lightbulb className="w-3.5 h-3.5" />
                      Lights On
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleSnow}
                  aria-label="Toggle snow"
                  title={room.snowing ? 'Pause snow' : 'Start snow'}
                  className={`p-2 rounded-lg transition-colors shrink-0 ${
                    room.snowing ? 'text-[#c8dcf7] bg-[#f4efe6]/10' : 'text-[#9e968b] hover:text-[#f4efe6]'
                  }`}
                >
                  <CloudSnow className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleSound}
                  aria-label="Toggle sound"
                  title={soundOn ? 'Mute sound' : 'Unmute sound'}
                  className="p-2 rounded-lg text-[#c4bbb0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors shrink-0"
                >
                  {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setCustomizeOpen(true)}
                  aria-label="Customize avatar"
                  title="Customize your model"
                  className="p-2 rounded-lg text-[#c4bbb0] hover:text-[#f4efe6] hover:bg-[#f4efe6]/10 transition-colors shrink-0"
                >
                  <UserCog className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="mt-1.5 text-[11px] font-medium tracking-wide text-[#e8d9f4] [text-shadow:0_1px_4px_rgba(0,0,0,0.9)] whitespace-nowrap">
            Made by Aarnav With Love
          </div>
        </div>
      )}

      {/* Hot Air Balloon Romantic Flower-Giving Caption */}
      {room && balloonState?.phase === 'received' && (
        <div className="fixed inset-x-0 top-24 sm:top-28 z-20 flex flex-col items-center pointer-events-none px-4 text-center animate-[fadeIn_0.8s_ease-out]">
          <div className="flex items-center gap-2 mb-1.5">
            <Heart className="w-4 h-4 fill-[#b799dc] text-[#b799dc]" />
            <Heart className="w-5 h-5 fill-[#ec8fb2] text-[#ec8fb2]" />
            <Heart className="w-4 h-4 fill-[#b799dc] text-[#b799dc]" />
          </div>
          <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[#ffeef7] [text-shadow:0_2px_18px_rgba(236,143,178,0.85),0_1px_4px_rgba(0,0,0,0.9)]">
            {balloonState.giverName} gave flowers to {balloonState.receiverName}
          </h2>
          <div className="pointer-events-auto mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => sendWs({ type: 'room:balloon' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#ec8fb2] text-[#1f121b] text-xs font-semibold hover:bg-[#f2a6c4] transition-colors whitespace-nowrap"
            >
              <Flower2 className="w-3.5 h-3.5" />
              Replay
            </button>
            <button
              type="button"
              onClick={() => sendWs({ type: 'room:balloon:exit' })}
              className="px-3.5 py-1.5 rounded-lg bg-[#16131c]/88 border border-[#f4efe6]/18 text-[#f4efe6] text-xs font-medium hover:bg-[#241f2e] transition-colors whitespace-nowrap"
            >
              Back to Room
            </button>
          </div>
        </div>
      )}

      {/* Couch Treat Moment Caption (Boy feeding 1 bite to girl -> eating himself / Coffee) */}
      {room && treatBanner && !celebrationPhase && !balloonState && (
        <div className="fixed inset-x-0 top-24 sm:top-28 z-20 flex flex-col items-center pointer-events-none px-4 text-center animate-[fadeIn_0.5s_ease-out]">
          <div className="flex items-center gap-2 mb-1">
            <Heart className="w-4 h-4 fill-[#b799dc] text-[#b799dc]" />
            <Heart className="w-4 h-4 fill-[#ec8fb2] text-[#ec8fb2]" />
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#ffeef7] [text-shadow:0_2px_16px_rgba(236,143,178,0.8),0_1px_4px_rgba(0,0,0,0.9)]">
            {treatBanner.phase === 'coffee'
              ? room.partners.filter((p) => p.pose === 'sitting').length > 1
                ? 'Sipping warm coffee together'
                : `${treatBanner.giverName} is sipping warm coffee`
              : treatBanner.phase === 'feeding'
                ? `${treatBanner.giverName} feeds 1 bite of ${treatBanner.treat} to ${treatBanner.receiverName}`
                : treatBanner.phase === 'boyEating'
                  ? `Now ${treatBanner.giverName} takes a bite of ${treatBanner.treat}`
                  : `${treatBanner.giverName} is enjoying ${treatBanner.treat}`}
          </h2>
        </div>
      )}

      {/* Mobile / Touch Virtual Joystick (hidden on laptop/desktop fine-pointer screens) */}
      {room && isMobileOrTouch && !framesOpen && !customizeOpen && !celebrationPhase && !balloonState && !isCuddling && !isSitting && (
        <MobileJoystick onChange={handleJoystickChange} />
      )}

      {/* Separate Mobile Camera Zoom In / Zoom Out Controls */}
      {room && isMobileOrTouch && !framesOpen && !customizeOpen && !chatOpen && (
        <div
          className="fixed right-5 bottom-28 z-20 flex flex-col gap-2.5 touch-none select-none"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Zoom in camera"
            onClick={() => engineRef.current?.zoomCamera(-0.42)}
            className="w-11 h-11 rounded-full bg-[#16131c]/78 border border-[#f4efe6]/22 text-[#f4efe6] active:bg-[#b799dc] active:text-[#17121e] flex items-center justify-center shadow-lg transition-colors"
          >
            <Plus className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out camera"
            onClick={() => engineRef.current?.zoomCamera(0.42)}
            className="w-11 h-11 rounded-full bg-[#16131c]/78 border border-[#f4efe6]/22 text-[#f4efe6] active:bg-[#b799dc] active:text-[#17121e] flex items-center justify-center shadow-lg transition-colors"
          >
            <Minus className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Wall Frames Upload Drawer */}
      {room && framesOpen && (
        <FramesDrawer
          frames={room.frames}
          activeFrameId={activeFrameId}
          onSelectFrame={setActiveFrameId}
          onUpload={handleUploadFrame}
          onClose={() => setFramesOpen(false)}
        />
      )}

      {/* Live In-Room Avatar Customizer */}
      {room && customizeOpen && me && (
        <CustomizeDrawer
          initialName={me.name}
          initialGender={me.gender}
          initialAppearance={me.appearance}
          onSave={handleCustomizeSave}
          onClose={() => setCustomizeOpen(false)}
        />
      )}

      {/* Ephemeral Real-Time Room Chat Drawer */}
      {room && chatOpen && (
        <ChatDrawer
          messages={room.chat || []}
          myId={myId}
          onSend={handleSendChat}
          onClose={() => setChatOpen(false)}
        />
      )}
    </div>
  );
}
