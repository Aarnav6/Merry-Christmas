import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AvatarPose,
  CatId,
  CatState,
  CouchTreat,
  CouchZone,
  FrameId,
  PartnerState,
  RoomSnapshot,
  WallFrameState,
} from '../shared/types.ts';
import { WALK_BOUNDS } from '../shared/types.ts';
import {
  buildAvatarRig,
  createCat,
  createCatCushion,
  createChristmasTree,
  createRosePot,
  createTulipPot,
  type AvatarRig,
  type CatRig,
  type ChristmasTreeHandle,
} from './models.ts';
import {
  createBrickTexture,
  createDeckTexture,
  createDefaultFrameTexture,
  createHeartTexture,
  createMoonHaloTexture,
  createMoonTexture,
  createNordicRugTexture,
  createOakFloorTexture,
  createPlaidQuiltTexture,
  createSoftGlowTexture,
  createWallpaperTexture,
} from './textures.ts';

export type CameraPreset = 'tpp' | 'overview' | 'bed' | 'tree' | 'balcony' | 'living';

export interface EngineCallbacks {
  onMove: (x: number, z: number, rotY: number, pose: AvatarPose) => void;
  onFrameClick: (frameId: FrameId) => void;
  onCatClick: (catId: CatId) => void;
  onPartnerClick: (partnerId: string) => void;
  onBedClick: () => void;
  onSofaClick?: (couch: CouchZone) => void;
  onCelebrationPhase?: (phase: 'fireworks' | 'happyChristmas' | 'iLoveYou' | 'done') => void;
  onBalloonPhase?: (phase: 'riding' | 'received' | 'done', info?: { giverName: string; receiverName: string }) => void;
  onTreatPhase?: (
    phase: 'feeding' | 'boyEating' | 'coffee' | 'soloEating' | 'done',
    info?: { treat: CouchTreat; giverName: string; receiverName: string | null },
  ) => void;
  onFireworkBurst?: (pitchOffset: number) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

interface HeartParticle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  active: boolean;
}

interface FireworkParticle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
  active: boolean;
}

interface FireworkBurstSpec {
  t: number;
  x: number;
  y: number;
  z: number;
  color: string;
  scale: number;
  pitch: number;
}

interface FrameMeshHandle {
  id: FrameId;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  defaultTex: THREE.CanvasTexture;
  currentTex: THREE.Texture | null;
  currentUrl: string | null;
}

interface SnowFlake {
  x: number;
  y: number;
  z: number;
  speed: number;
  drift: number;
  phase: number;
  scale: number;
}

interface FireEmber {
  mesh: THREE.Mesh;
  baseZ: number;
  speed: number;
  phase: number;
}

interface CatRoamState {
  targetX: number;
  targetZ: number;
  pauseTimer: number;
  walking: boolean;
  waypoints: { x: number; z: number }[];
  waypointIdx: number;
}

const CAMERA_PRESETS: Record<Exclude<CameraPreset, 'tpp'>, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  overview: { pos: new THREE.Vector3(0.25, 2.65, 3.1), target: new THREE.Vector3(0.15, 1.05, -1.75) },
  living: { pos: new THREE.Vector3(1.0, 2.05, 2.9), target: new THREE.Vector3(1.0, 1.15, -2.0) },
  bed: { pos: new THREE.Vector3(-1.35, 1.88, 1.4), target: new THREE.Vector3(-3.05, 0.85, -2.05) },
  tree: { pos: new THREE.Vector3(1.25, 1.98, 2.35), target: new THREE.Vector3(3.85, 1.38, -2.15) },
  balcony: { pos: new THREE.Vector3(5.45, 2.05, 2.25), target: new THREE.Vector3(12.5, 2.0, -2.6) },
};

// Reusable math helpers outside loop
const _tmpMat = new THREE.Matrix4();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class RoomEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;

  // Dynamic room state
  private lightsOn = true;
  private lightMix = 1; // 1 = on, 0 = off (christmas tree only!)
  private snowing = true;
  private myId: string | null = null;
  private partnersData = new Map<string, PartnerState>();
  private avatarRigs = new Map<string, AvatarRig>();
  private catRigs = new Map<CatId, CatRig>();
  private frameHandles = new Map<FrameId, FrameMeshHandle>();
  private interactiveTargets: THREE.Object3D[] = [];
  private walkableMeshes: THREE.Object3D[] = [];

  // Lighting refs for smooth lights-off transition
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private moonLight!: THREE.DirectionalLight;
  private fillLight!: THREE.PointLight;
  private bedsideLightL!: THREE.PointLight;
  private bedsideLightR!: THREE.PointLight;
  private floorLampLight!: THREE.PointLight;
  private floorLampBulbMat!: THREE.MeshStandardMaterial;
  private ceilingLampBulbMat!: THREE.MeshStandardMaterial;
  private bedsideBulbMats: THREE.MeshStandardMaterial[] = [];
  private hearthLight!: THREE.PointLight;
  private fireFlames: THREE.Mesh[] = [];
  private fireGlowSprite!: THREE.Sprite;
  private fireEmbers: FireEmber[] = [];
  private catRoam = new Map<CatId, CatRoamState>();
  private balconyStringMats: THREE.MeshStandardMaterial[] = [];
  private treeHandle!: ChristmasTreeHandle;
  private quiltMesh!: THREE.Mesh;
  private steamPuffs: { mesh: THREE.Mesh; baseY: number; offset: number }[] = [];

  // Snow, Hearts & Heart Fireworks
  private snowMesh!: THREE.InstancedMesh;
  private snowFlakes: SnowFlake[] = [];
  private hearts: HeartParticle[] = [];
  private heartTex!: THREE.CanvasTexture;
  private fireworks: FireworkParticle[] = [];
  private fireworkGlowTex!: THREE.CanvasTexture;
  private fireworkLight!: THREE.PointLight;
  private fireworkSchedule: FireworkBurstSpec[] = [];
  private nextBurstIdx = 0;
  private celebrationActive = false;
  private celebrationTime = 0;
  private celebrationPhase: 'idle' | 'fireworks' | 'happyChristmas' | 'iLoveYou' = 'idle';

  // Hot Air Balloon & Flower Bouquet Ride
  private balloonGroup!: THREE.Group;
  private balloonFlameMesh!: THREE.Mesh;
  private balloonLight!: THREE.PointLight;
  private bouquetGroup!: THREE.Group;
  private balloonActive = false;
  private balloonTime = 0;
  private balloonGiverId: string | null = null;
  private balloonReceiverId: string | null = null;
  private balloonReceivedFired = false;
  private balloonFollowupA = false;
  private balloonFollowupB = false;

  // Couch Treats (Coffee, Cake, Pasta — boy feeds 1 bite to girl then eats himself!)
  private treatMugs: THREE.Group[] = [];
  private treatMugSteams: { mesh: THREE.Mesh; offset: number }[][] = [];
  private cakePlateGroup!: THREE.Group;
  private pastaBowlGroup!: THREE.Group;
  private treatForkGroup!: THREE.Group;
  private forkCakeBite!: THREE.Mesh;
  private forkPastaBite!: THREE.Group;
  private activeTreat: {
    treat: CouchTreat;
    feedMode: boolean;
    giverId: string;
    giverName: string;
    receiverId: string | null;
    receiverName: string | null;
    couchZone: CouchZone;
    time: number;
    duration: number;
    fedFired: boolean;
    boyAteFired: boolean;
    coffeeSipFired: boolean;
  } | null = null;

  // Avatar & interaction timers
  private localWalkTarget: { x: number; z: number } | null = null;
  private keysDown = new Set<string>();
  private joyForward = 0;
  private joyStrafe = 0;
  private lastMoveSend = 0;
  private patTimers = new Map<string, number>();
  private receivedPatTimers = new Map<string, number>();
  private kissTimers = new Map<string, number>();
  private kissHeartCooldown = 0;
  private hugTimers = new Map<string, number>();
  private hugHeartCooldown = 0;
  private interactionPair: { a: string; b: string } | null = null;
  private petTimers = new Map<string, number>();
  private cuddleCount = 0;
  private lastHeartTime = 0;

  // Camera transition state (Fortnite-style over-the-right-shoulder TPP camera!)
  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;
  private tppMode = true;
  private tppUserOrbiting = false;
  private tppYaw = Math.PI;
  private tppPitch = 0.12;
  private tppDist = 2.65;
  private tppDragging = false;
  private moveBasisYaw: number | null = null;
  private lastDragPos = { x: 0, y: 0 };
  private camGoalFov = 58;
  private lobbyMode = true;

  // Pointer drag distinction
  private pointerDownPos = { x: 0, y: 0 };

  // Image texture loader
  private textureLoader = new THREE.TextureLoader();

  // Bound event listeners
  private onResizeBound: () => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c1224');
    this.scene.fog = new THREE.FogExp2('#0c1224', 0.022);

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 120);
    this.camera.position.copy(CAMERA_PRESETS.overview.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Mandatory studio environment map for crisp metallic & glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.65;
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.target.copy(CAMERA_PRESETS.overview.target);
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 17.5;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener('start', () => {
      this.camGoalPos = null;
      this.camGoalTarget = null;
      this.tppUserOrbiting = true;
    });
    this.controls.addEventListener('end', () => {
      if (this.tppMode && !this.lobbyMode && !this.celebrationActive) {
        const dx = this.controls.target.x - this.camera.position.x;
        const dz = this.controls.target.z - this.camera.position.z;
        if (Math.hypot(dx, dz) > 0.1) {
          this.tppYaw = Math.atan2(dx, dz);
        }
        this.tppUserOrbiting = false;
      }
    });

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    this.buildLighting();
    this.buildRoomArchitecture(maxAniso);
    this.buildBedroomAndFlowers(maxAniso);
    this.buildLivingRoomAndHearth(maxAniso);
    this.buildChristmasCorner();
    this.buildWallFrames();
    this.buildBalconyAndMoon(maxAniso);
    this.buildHotAirBalloon();
    this.buildCouchTreatProps();
    this.buildCats();
    this.buildHeartPool();
    this.buildFireworkPool();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onResizeBound = () => this.handleResize();
    this.onPointerDownBound = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastDragPos = { x: e.clientX, y: e.clientY };
      if (this.tppMode && !this.lobbyMode && !this.celebrationActive) {
        this.tppDragging = true;
      }
    };
    this.onPointerMoveBound = (e) => {
      if (!this.tppMode || this.lobbyMode || this.celebrationActive || !this.tppDragging) return;
      const dx = e.clientX - this.lastDragPos.x;
      const dy = e.clientY - this.lastDragPos.y;
      this.lastDragPos = { x: e.clientX, y: e.clientY };
      // Fortnite Battle Royale mouse-look: drag right looks right (yaw decreases), drag up looks up (pitch decreases)
      this.tppYaw -= dx * 0.0052;
      this.tppPitch = THREE.MathUtils.clamp(this.tppPitch + dy * 0.0044, -0.55, 0.62);
      if (this.moveBasisYaw !== null) {
        this.moveBasisYaw = this.tppYaw;
      } else if (this.myId) {
        const me = this.partnersData.get(this.myId);
        const busyFaceLock =
          (this.patTimers.get(this.myId) ?? 0) > 0 ||
          (this.receivedPatTimers.get(this.myId) ?? 0) > 0 ||
          (this.kissTimers.get(this.myId) ?? 0) > 0 ||
          (this.hugTimers.get(this.myId) ?? 0) > 0;
        if (me && me.pose !== 'cuddling' && me.pose !== 'sitting' && !busyFaceLock) {
          me.rotY = this.tppYaw;
        }
      }
    };
    this.onPointerUpBound = (e) => {
      this.tppDragging = false;
      this.handlePointerUp(e);
    };
    this.onWheelBound = (e) => {
      if (!this.tppMode || this.lobbyMode || this.celebrationActive) return;
      this.tppDist = THREE.MathUtils.clamp(this.tppDist + e.deltaY * 0.0018, 1.9, 3.85);
    };
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.keysDown.delete(e.code);
    this.onContextLostBound = (e) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    };
    this.onContextRestoredBound = () => {
      this.callbacks.onContextRestored?.();
    };

    window.addEventListener('resize', this.onResizeBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('wheel', this.onWheelBound, { passive: true });
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.lastTime = performance.now();
    this.tick();
  }

  private buildLighting() {
    // Cool midnight hemisphere fill vs warm floor bounce
    this.hemiLight = new THREE.HemisphereLight('#bfd2f2', '#6b4d38', 0.68);
    this.scene.add(this.hemiLight);

    // Warm main interior directional key light (inside ceiling height so enclosed ceiling never blocks it)
    this.keyLight = new THREE.DirectionalLight('#ffecd2', 1.15);
    this.keyLight.position.set(1.8, 3.4, 2.2);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 16;
    const d = 8.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    // Subtle cool moonlight directional rim from the full moon outside the balcony
    this.moonLight = new THREE.DirectionalLight('#b4cef5', 0.85);
    this.moonLight.position.set(20, 10, -7);
    this.moonLight.castShadow = false;
    this.scene.add(this.moonLight);

    // Interior ceiling fill point light
    this.fillLight = new THREE.PointLight('#ffe2ba', 9.2, 20, 1.25);
    this.fillLight.position.set(0.0, 3.12, 0.25);
    this.scene.add(this.fillLight);
  }

  private buildRoomArchitecture(aniso: number) {
    const floorTex = createOakFloorTexture(aniso);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      roughnessMap: floorTex.roughnessMap,
      roughness: 0.78,
      metalness: 0.02,
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.22, 7.2), floorMat);
    floor.position.set(0, -0.11, 0);
    floor.receiveShadow = true;
    floor.userData = { walkSurface: true };
    this.scene.add(floor);
    this.walkableMeshes.push(floor);
    this.interactiveTargets.push(floor);

    // Base plinth around floor edge so diorama looks architectural
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(10.65, 0.16, 7.45),
      new THREE.MeshStandardMaterial({ color: '#2b2019', roughness: 0.85 }),
    );
    plinth.position.set(0, -0.26, 0);
    this.scene.add(plinth);

    const wallTex = createWallpaperTexture(aniso);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
    const wainscotMat = new THREE.MeshStandardMaterial({ color: '#e6dfd3', roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#4d3527', roughness: 0.65 });

    // Back wall (z = -3.6)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.55, 3.6, 0.18), wallMat);
    backWall.position.set(0, 1.8, -3.69);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    // Back wainscoting
    const backWain = new THREE.Mesh(new THREE.BoxGeometry(10.42, 0.92, 0.06), wainscotMat);
    backWain.position.set(0, 0.46, -3.58);
    backWain.receiveShadow = true;
    this.scene.add(backWain);

    const backRail = new THREE.Mesh(new THREE.BoxGeometry(10.46, 0.065, 0.09), trimMat);
    backRail.position.set(0, 0.93, -3.57);
    this.scene.add(backRail);

    // Left wall (x = -5.2)
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.6, 7.36), wallMat);
    leftWall.position.set(-5.29, 1.8, 0);
    leftWall.receiveShadow = true;
    this.scene.add(leftWall);

    const leftWain = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 7.22), wainscotMat);
    leftWain.position.set(-5.18, 0.46, 0);
    leftWain.receiveShadow = true;
    this.scene.add(leftWain);

    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.065, 7.26), trimMat);
    leftRail.position.set(-5.17, 0.93, 0);
    this.scene.add(leftRail);

    // Front wall (z = +3.69) — fully encloses the cozy Christmas room!
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(10.76, 3.6, 0.18), wallMat);
    frontWall.position.set(0, 1.8, 3.69);
    frontWall.receiveShadow = true;
    this.scene.add(frontWall);

    const frontWain = new THREE.Mesh(new THREE.BoxGeometry(10.42, 0.92, 0.06), wainscotMat);
    frontWain.position.set(0, 0.46, 3.58);
    frontWain.receiveShadow = true;
    this.scene.add(frontWain);

    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(10.46, 0.065, 0.09), trimMat);
    frontRail.position.set(0, 0.93, 3.57);
    this.scene.add(frontRail);

    // Cozy front-wall door & Christmas wreath so turning around in Fortnite TPP feels lived-in!
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.16, 2.24, 0.06), trimMat);
    doorMesh.position.set(0, 1.12, 3.56);
    this.scene.add(doorMesh);
    const doorKnob = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#d4ab6a', metalness: 0.85, roughness: 0.25 }),
    );
    doorKnob.position.set(0.42, 1.04, 3.49);
    this.scene.add(doorKnob);
    const wreath = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.075, 10, 22),
      new THREE.MeshStandardMaterial({ color: '#265339', roughness: 0.88 }),
    );
    wreath.position.set(0, 1.72, 3.48);
    this.scene.add(wreath);
    const bowMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.12, 0.06),
      new THREE.MeshStandardMaterial({ color: '#b83546', roughness: 0.72 }),
    );
    bowMesh.position.set(0, 1.98, 3.46);
    this.scene.add(bowMesh);

    // Enclosed Plaster Ceiling with rustic walnut beams & crown molding!
    const ceilingMat = new THREE.MeshStandardMaterial({ color: '#ede6da', roughness: 0.94 });
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(10.76, 0.18, 7.56), ceilingMat);
    ceiling.position.set(0, 3.69, 0);
    ceiling.castShadow = false;
    ceiling.receiveShadow = true;
    this.scene.add(ceiling);

    for (const bx of [-3.3, -1.1, 1.1, 3.3]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 7.28), trimMat);
      beam.position.set(bx, 3.52, 0);
      this.scene.add(beam);
    }

    // Crown molding trim around ceiling perimeter
    for (const mz of [-3.54, 3.54]) {
      const cm = new THREE.Mesh(new THREE.BoxGeometry(10.46, 0.12, 0.12), trimMat);
      cm.position.set(0, 3.54, mz);
      this.scene.add(cm);
    }
    for (const mx of [-5.14, 5.14]) {
      const cm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 7.26), trimMat);
      cm.position.set(mx, 3.54, 0);
      this.scene.add(cm);
    }

    // Warm flush-mount brass ceiling pendant fixture (dims smoothly on Lights Off!)
    const canopy = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.24, 0.08, 20),
      new THREE.MeshStandardMaterial({ color: '#c8a369', metalness: 0.85, roughness: 0.26 }),
    );
    canopy.position.set(0, 3.56, 0.25);
    this.scene.add(canopy);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: '#c8a369', metalness: 0.85, roughness: 0.26 }),
    );
    stem.position.set(0, 3.42, 0.25);
    this.scene.add(stem);
    this.ceilingLampBulbMat = new THREE.MeshStandardMaterial({
      color: '#fff4da',
      emissive: '#ffcf86',
      emissiveIntensity: 2.0,
      roughness: 0.35,
    });
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), this.ceilingLampBulbMat);
    globe.scale.set(1.15, 0.72, 1.15);
    globe.position.set(0, 3.24, 0.25);
    this.scene.add(globe);

    // Right wall (x = +5.2) with WIDE panoramic sliding door opening to Balcony (z = -0.6 to 2.55)
    const rightBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.6, 3.0), wallMat);
    rightBack.position.set(5.29, 1.8, -2.1);
    rightBack.receiveShadow = true;
    this.scene.add(rightBack);

    const rightHeader = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 3.45), wallMat);
    rightHeader.position.set(5.29, 3.15, 1.05);
    this.scene.add(rightHeader);

    const rightFrontPillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.6, 0.85), wallMat);
    rightFrontPillar.position.set(5.29, 1.8, 3.18);
    this.scene.add(rightFrontPillar);

    // Wood door frame & center mullion (open doorway view to moon!)
    const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 3.25), trimMat);
    doorFrameTop.position.set(5.26, 2.7, 0.98);
    this.scene.add(doorFrameTop);
    for (const pz of [-0.6, 2.55]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.72, 0.1), trimMat);
      post.position.set(5.26, 1.36, pz);
      this.scene.add(post);
    }

    // Sliding glass door panels (subtle reflective transparent glass panes flanking the wide opening)
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#dce9ff',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    for (const pz of [-0.22, 2.18]) {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.58, 0.72), glassMat);
      pane.position.set(5.28, 1.32, pz);
      pane.renderOrder = 5;
      this.scene.add(pane);

      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.6, 0.055), trimMat);
      stile.position.set(5.28, 1.32, pz + (pz < 0 ? 0.36 : -0.36));
      this.scene.add(stile);
    }

    // Soft draped cream curtains framing the balcony glass doors
    const curtainMat = new THREE.MeshStandardMaterial({ color: '#e9e1d4', roughness: 0.92 });
    for (const cz of [-0.82, 2.74]) {
      const curtain = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 2.78, 12), curtainMat);
      curtain.scale.set(0.6, 1, 1.05);
      curtain.position.set(5.06, 1.4, cz);
      this.scene.add(curtain);
    }
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 4.1, 10),
      new THREE.MeshStandardMaterial({ color: '#c8a369', metalness: 0.85, roughness: 0.25 }),
    );
    rod.rotation.x = Math.PI / 2;
    rod.position.set(5.04, 2.86, 0.98);
    this.scene.add(rod);

    // Subtle garland with warm lights over the balcony doorway
    const garlandMat = new THREE.MeshStandardMaterial({ color: '#265339', roughness: 0.86 });
    const gCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(5.04, 2.84, -0.78),
      new THREE.Vector3(5.02, 2.68, 0.08),
      new THREE.Vector3(5.04, 2.82, 0.98),
      new THREE.Vector3(5.02, 2.68, 1.88),
      new THREE.Vector3(5.04, 2.84, 2.72),
    ]);
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(gCurve, 32, 0.06, 8, false), garlandMat));

    // Nordic Living Room Rug (offset y = 0.018 to prevent Z-fighting!)
    const rugTex = createNordicRugTexture(aniso);
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(4.3, 0.024, 3.0),
      new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }),
    );
    rug.position.set(0.85, 0.012, -0.7);
    rug.receiveShadow = true;
    rug.userData = { walkSurface: true };
    this.scene.add(rug);
    this.walkableMeshes.push(rug);
    this.interactiveTargets.push(rug);

    // Soft bedroom rug runner beside bed
    const bedRug = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.022, 0.9),
      new THREE.MeshStandardMaterial({ color: '#dfd6c8', roughness: 0.96 }),
    );
    bedRug.position.set(-3.05, 0.011, 0.1);
    bedRug.receiveShadow = true;
    bedRug.userData = { walkSurface: true };
    this.scene.add(bedRug);
    this.walkableMeshes.push(bedRug);
    this.interactiveTargets.push(bedRug);
  }

  private buildBedroomAndFlowers(aniso: number) {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-3.05, 0, -1.95);
    this.scene.add(bedGroup);

    const walnutMat = new THREE.MeshStandardMaterial({ color: '#4d3324', roughness: 0.56 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#cca468', metalness: 0.82, roughness: 0.28 });
    const sheetMat = new THREE.MeshStandardMaterial({ color: '#f3ede3', roughness: 0.9 });
    const quiltTex = createPlaidQuiltTexture(aniso);
    const quiltMat = new THREE.MeshStandardMaterial({ map: quiltTex, roughness: 0.88 });

    // Wooden bed frame base + legs
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.22, 2.55), walnutMat);
    frame.position.y = 0.24;
    frame.castShadow = true;
    frame.receiveShadow = true;
    bedGroup.add(frame);

    for (const lx of [-1.0, 1.0]) {
      for (const lz of [-1.18, 1.18]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, 0.18, 10), walnutMat);
        leg.position.set(lx, 0.09, lz);
        bedGroup.add(leg);
      }
    }

    // Tufted cream headboard with walnut trim
    const headBack = new THREE.Mesh(new THREE.BoxGeometry(2.22, 1.18, 0.12), walnutMat);
    headBack.position.set(0, 0.78, -1.26);
    headBack.castShadow = true;
    bedGroup.add(headBack);

    const headPad = new THREE.Mesh(
      new THREE.BoxGeometry(2.02, 0.92, 0.11),
      new THREE.MeshStandardMaterial({ color: '#e6ddd0', roughness: 0.92 }),
    );
    headPad.position.set(0, 0.82, -1.19);
    bedGroup.add(headPad);

    // Plush mattress
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.24, 2.42), sheetMat);
    mattress.position.set(0, 0.44, 0.0);
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    mattress.userData = { bedTarget: true };
    bedGroup.add(mattress);
    this.interactiveTargets.push(mattress);

    // Cozy folded plaid quilt duvet (tucks snugly up to chests, clear of pillows & heads!)
    this.quiltMesh = new THREE.Mesh(new THREE.BoxGeometry(2.09, 0.14, 1.56), quiltMat);
    this.quiltMesh.position.set(0, 0.56, 0.42);
    this.quiltMesh.castShadow = true;
    this.quiltMesh.receiveShadow = true;
    this.quiltMesh.userData = { bedTarget: true };
    bedGroup.add(this.quiltMesh);
    this.interactiveTargets.push(this.quiltMesh);

    // Two plush sleeping pillows + two decorative throw pillows
    for (const px of [-0.52, 0.52]) {
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.44), sheetMat);
      pillow.position.set(px, 0.62, -0.84);
      pillow.rotation.x = 0.16;
      pillow.castShadow = true;
      bedGroup.add(pillow);

      const accentPillow = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.24, 0.14),
        new THREE.MeshStandardMaterial({ color: px < 0 ? '#2e5742' : '#9c3238', roughness: 0.9 }),
      );
      accentPillow.position.set(px, 0.67, -0.62);
      accentPillow.rotation.x = -0.25;
      bedGroup.add(accentPillow);
    }

    // Matching Nightstands flanking the bed
    const nightstandPositions = [
      { x: -4.55, z: -2.92, side: 'left' as const },
      { x: -1.55, z: -2.92, side: 'right' as const },
    ];
    for (const ns of nightstandPositions) {
      const stand = new THREE.Group();
      stand.position.set(ns.x, 0, ns.z);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.56), walnutMat);
      body.position.y = 0.32;
      body.castShadow = true;
      body.receiveShadow = true;
      stand.add(body);

      const drawerLine = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.014, 0.02), brassMat);
      drawerLine.position.set(0, 0.32, 0.285);
      stand.add(drawerLine);

      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), brassMat);
      knob.position.set(0, 0.43, 0.295);
      stand.add(knob);

      // Bedside warm table lamp
      const lampX = ns.side === 'left' ? -0.14 : 0.14;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.095, 0.2, 14),
        new THREE.MeshStandardMaterial({ color: '#ddd4c5', roughness: 0.45 }),
      );
      base.position.set(lampX, 0.7, -0.06);
      stand.add(base);

      const shadeMat = new THREE.MeshStandardMaterial({
        color: '#f7e5c5',
        emissive: '#ffbe6b',
        emissiveIntensity: 1.4,
        roughness: 0.85,
      });
      this.bedsideBulbMats.push(shadeMat);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.14, 0.2, 16, 1, false), shadeMat);
      shade.position.set(lampX, 0.88, -0.06);
      stand.add(shade);

      const light = new THREE.PointLight('#ffcb82', 2.4, 5.2, 1.8);
      light.position.set(lampX, 0.88, 0.12);
      stand.add(light);
      if (ns.side === 'left') this.bedsideLightL = light;
      else this.bedsideLightR = light;

      this.scene.add(stand);
    }

    // === ROSES & TULIPS FLOWER POTS RIGHT NEXT TO THE BED ===
    // 1. Rose pot on the left nightstand
    const roseNightstand = createRosePot(0.72, '#a85a44');
    roseNightstand.position.set(-4.36, 0.6, -2.74);
    this.scene.add(roseNightstand);

    // 2. Tulip pot on the right nightstand
    const tulipNightstand = createTulipPot(0.72, '#dfd5c6');
    tulipNightstand.position.set(-1.74, 0.6, -2.74);
    this.scene.add(tulipNightstand);

    // 3. Statement Rose floor pot beside the left foot of the bed
    const roseFloor = createRosePot(1.32, '#9e533e');
    roseFloor.position.set(-4.58, 0, -0.95);
    this.scene.add(roseFloor);

    // 4. Statement Tulip floor pot beside the right side of the bed
    const tulipFloor = createTulipPot(1.28, '#e3d9ca');
    tulipFloor.position.set(-1.42, 0, -1.05);
    this.scene.add(tulipFloor);
  }

  private buildLivingRoomAndHearth(aniso: number) {
    // Plush Cream Loveseat Sofa
    const sofa = new THREE.Group();
    sofa.position.set(1.0, 0, -2.45);
    const fabricMat = new THREE.MeshStandardMaterial({ color: '#e6dfd3', roughness: 0.94 });
    const legMat = new THREE.MeshStandardMaterial({ color: '#473021', roughness: 0.62 });

    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.34, 0.95), fabricMat);
    seat.position.y = 0.36;
    seat.castShadow = true;
    seat.receiveShadow = true;
    seat.userData = { sofaTarget: 'living' };
    sofa.add(seat);
    this.interactiveTargets.push(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.62, 0.28), fabricMat);
    back.position.set(0, 0.72, -0.34);
    back.castShadow = true;
    back.userData = { sofaTarget: 'living' };
    sofa.add(back);
    this.interactiveTargets.push(back);

    for (const ax of [-1.06, 1.06]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.95), fabricMat);
      arm.position.set(ax, 0.52, 0);
      arm.castShadow = true;
      sofa.add(arm);
    }

    for (const lx of [-1.02, 1.02]) {
      for (const lz of [-0.36, 0.36]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.2, 8), legMat);
        leg.position.set(lx, 0.1, lz);
        sofa.add(leg);
      }
    }

    // Festive throw pillows on sofa
    const pillowColors = ['#9c3238', '#2e5742', '#d7af6d'];
    pillowColors.forEach((col, i) => {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.34, 0.13),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }),
      );
      p.position.set(-0.74 + i * 0.74, 0.64, -0.14);
      p.rotation.z = (i - 1) * -0.18;
      p.rotation.x = -0.2;
      sofa.add(p);
    });
    this.scene.add(sofa);

    // Tall Brass Floor Lamp beside the sofa
    const lamp = new THREE.Group();
    lamp.position.set(2.55, 0, -2.75);
    const brassMat = new THREE.MeshStandardMaterial({ color: '#cfa86d', metalness: 0.85, roughness: 0.25 });
    const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.05, 18), brassMat);
    lBase.position.y = 0.025;
    lamp.add(lBase);
    const lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.72, 10), brassMat);
    lPole.position.y = 0.86;
    lamp.add(lPole);
    this.floorLampBulbMat = new THREE.MeshStandardMaterial({
      color: '#ffefcf',
      emissive: '#ffbe68',
      emissiveIntensity: 1.5,
      roughness: 0.82,
    });
    const lShade = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.29, 0.34, 18), this.floorLampBulbMat);
    lShade.position.y = 1.78;
    lamp.add(lShade);
    this.floorLampLight = new THREE.PointLight('#ffd08a', 4.2, 8.5, 1.5);
    this.floorLampLight.position.y = 1.65;
    lamp.add(this.floorLampLight);
    this.scene.add(lamp);

    // Coffee table with two steaming hot cocoa mugs & cookie plate
    const table = new THREE.Group();
    table.position.set(1.0, 0, -0.85);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#61402a', roughness: 0.5 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.07, 0.72), woodMat);
    top.position.y = 0.42;
    top.castShadow = true;
    top.receiveShadow = true;
    table.add(top);

    for (const lx of [-0.56, 0.56]) {
      for (const lz of [-0.25, 0.25]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.4, 8), woodMat);
        leg.position.set(lx, 0.2, lz);
        table.add(leg);
      }
    }

    // Two hot cocoa mugs with steam puffs
    const mugColors = ['#9c3238', '#2e5742'];
    mugColors.forEach((col, i) => {
      const mx = i === 0 ? -0.34 : -0.06;
      const mz = i === 0 ? 0.06 : -0.08;
      const mug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.048, 0.11, 14),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 }),
      );
      mug.position.set(mx, 0.51, mz);
      table.add(mug);

      const cocoa = new THREE.Mesh(
        new THREE.CircleGeometry(0.048, 12),
        new THREE.MeshStandardMaterial({ color: '#45281c', roughness: 0.3 }),
      );
      cocoa.rotation.x = -Math.PI / 2;
      cocoa.position.set(mx, 0.562, mz);
      table.add(cocoa);

      for (let s = 0; s < 2; s++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.028, 8, 8),
          new THREE.MeshBasicMaterial({ color: '#fff8ee', transparent: true, opacity: 0.22, depthWrite: false }),
        );
        puff.position.set(mx, 0.62 + s * 0.08, mz);
        table.add(puff);
        this.steamPuffs.push({ mesh: puff, baseY: 0.61, offset: i * 1.4 + s * 1.6 });
      }
    });

    // Small plate of gingerbread cookies
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.11, 0.022, 18),
      new THREE.MeshStandardMaterial({ color: '#ebe4d8', roughness: 0.35 }),
    );
    plate.position.set(0.32, 0.465, 0.04);
    table.add(plate);
    for (let c = 0; c < 3; c++) {
      const ang = (c * Math.PI * 2) / 3;
      const cookie = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.014, 10),
        new THREE.MeshStandardMaterial({ color: '#a86f3d', roughness: 0.8 }),
      );
      cookie.position.set(0.32 + Math.cos(ang) * 0.055, 0.482, 0.04 + Math.sin(ang) * 0.055);
      table.add(cookie);
    }
    this.scene.add(table);

    // Cozy Brick Fireplace / Hearth on Left Wall (x = -4.85, z = 1.45)
    const fp = new THREE.Group();
    fp.position.set(-4.85, 0, 1.45);
    const brickTex = createBrickTexture(aniso);
    const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88 });
    const mantelMat = new THREE.MeshStandardMaterial({ color: '#4c3224', roughness: 0.6 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.38, 1.85), brickMat);
    body.position.y = 0.69;
    body.castShadow = true;
    body.receiveShadow = true;
    fp.add(body);

    // Dark firebox recess (deeper hearth opening so flames blaze vividly!)
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.78, 1.12),
      new THREE.MeshStandardMaterial({ color: '#1a1110', roughness: 0.96 }),
    );
    firebox.position.set(0.24, 0.44, 0);
    fp.add(firebox);

    // Glowing coal/ember bed inside fireplace
    const emberBed = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.08, 0.88),
      new THREE.MeshStandardMaterial({
        color: '#ff5e1f',
        emissive: '#ff4d0d',
        emissiveIntensity: 3.4,
        roughness: 0.9,
        toneMapped: false,
      }),
    );
    emberBed.position.set(0.34, 0.1, 0);
    fp.add(emberBed);

    // Crossed charred firewood logs
    for (let l = 0; l < 3; l++) {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.068, 0.76, 8),
        new THREE.MeshStandardMaterial({ color: '#331d14', roughness: 0.92 }),
      );
      log.rotation.x = Math.PI / 2;
      log.rotation.z = l === 0 ? 0.18 : l === 1 ? -0.22 : 0.04;
      log.position.set(0.35 + (l === 2 ? 0.04 : 0), 0.16 + (l === 2 ? 0.07 : 0), (l - 1) * 0.08);
      fp.add(log);
    }

    // Layered vividly burning flames (outer crimson-orange, mid amber, bright golden core!)
    const flameSpecs = [
      { z: -0.24, r: 0.12, h: 0.44, c: '#ff4d1a', x: 0.36 },
      { z: -0.09, r: 0.135, h: 0.54, c: '#ff7e21', x: 0.38 },
      { z: 0.08, r: 0.14, h: 0.56, c: '#ff6919', x: 0.37 },
      { z: 0.24, r: 0.11, h: 0.4, c: '#ff4514', x: 0.36 },
      { z: -0.04, r: 0.085, h: 0.38, c: '#ffd147', x: 0.41 },
      { z: 0.1, r: 0.08, h: 0.34, c: '#ffe88a', x: 0.41 },
      { z: 0.02, r: 0.06, h: 0.28, c: '#fff6cc', x: 0.42 },
    ];
    flameSpecs.forEach((fs) => {
      const fMat = new THREE.MeshBasicMaterial({
        color: fs.c,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flame = new THREE.Mesh(new THREE.ConeGeometry(fs.r, fs.h, 8), fMat);
      flame.position.set(fs.x, 0.22 + fs.h * 0.44, fs.z);
      fp.add(flame);
      this.fireFlames.push(flame);
    });

    // Warm radiant fireplace glow halo
    this.fireGlowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTexture(),
        color: '#ff9642',
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.fireGlowSprite.position.set(0.46, 0.42, 0);
    this.fireGlowSprite.scale.setScalar(1.35);
    fp.add(this.fireGlowSprite);

    // Rising glowing spark embers inside the fireplace
    const emberGeo = new THREE.SphereGeometry(0.018, 6, 6);
    for (let e = 0; e < 12; e++) {
      const em = new THREE.Mesh(
        emberGeo,
        new THREE.MeshBasicMaterial({ color: e % 2 === 0 ? '#ffd86b' : '#ff7b29', transparent: true, opacity: 0.9 }),
      );
      const baseZ = (Math.random() - 0.5) * 0.56;
      em.position.set(0.38 + (Math.random() - 0.5) * 0.08, 0.22, baseZ);
      fp.add(em);
      this.fireEmbers.push({ mesh: em, baseZ, speed: 0.55 + Math.random() * 0.55, phase: Math.random() * 3.14 });
    }

    this.hearthLight = new THREE.PointLight('#ff8f3a', 3.4, 7.5, 1.5);
    this.hearthLight.position.set(0.95, 0.52, 0);
    fp.add(this.hearthLight);

    // Mantel shelf & festive stockings
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.1, 2.08), mantelMat);
    shelf.position.set(0.05, 1.4, 0);
    shelf.castShadow = true;
    fp.add(shelf);

    // 3 hanging stockings
    const sockCols = ['#a83238', '#2c5c44', '#a83238'];
    sockCols.forEach((col, i) => {
      const sz = -0.58 + i * 0.58;
      const cuff = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.09, 0.18),
        new THREE.MeshStandardMaterial({ color: '#f2ece2', roughness: 0.9 }),
      );
      cuff.position.set(0.42, 1.28, sz);
      fp.add(cuff);
      const sock = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.28, 0.15),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.88 }),
      );
      sock.position.set(0.42, 1.12, sz);
      fp.add(sock);
      const toe = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.1, 0.21),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.88 }),
      );
      toe.position.set(0.42, 0.99, sz + 0.05);
      fp.add(toe);
    });

    this.scene.add(fp);
  }

  private buildChristmasCorner() {
    this.treeHandle = createChristmasTree();
    this.treeHandle.group.position.set(3.85, 0, -2.25);
    this.scene.add(this.treeHandle.group);
  }

  private buildWallFrames() {
    const configs: {
      id: FrameId;
      pos: [number, number, number];
      rotY: number;
      w: number;
      h: number;
      title: string;
      subtitle: string;
    }[] = [
      { id: 'sofa', pos: [1.0, 2.15, -3.55], rotY: 0, w: 1.95, h: 1.32, title: 'Our Favorite Memory', subtitle: 'Click to hang your photo' },
      { id: 'bed', pos: [-3.05, 2.12, -3.55], rotY: 0, w: 1.55, h: 1.08, title: 'Roses & Winter Night', subtitle: 'Click to hang your photo' },
      { id: 'balcony', pos: [-5.14, 2.28, 1.45], rotY: Math.PI / 2, w: 1.38, h: 0.98, title: 'Holiday Hearth', subtitle: 'Click to hang your photo' },
    ];

    const frameWoodMat = new THREE.MeshStandardMaterial({ color: '#4c3223', roughness: 0.52 });
    const brassTrimMat = new THREE.MeshStandardMaterial({ color: '#d0ab6e', metalness: 0.85, roughness: 0.28 });
    const matBoardMat = new THREE.MeshStandardMaterial({ color: '#f2ece2', roughness: 0.88 });

    for (const cfg of configs) {
      const fGroup = new THREE.Group();
      fGroup.position.set(...cfg.pos);
      fGroup.rotation.y = cfg.rotY;

      const outer = new THREE.Mesh(new THREE.BoxGeometry(cfg.w + 0.16, cfg.h + 0.16, 0.06), frameWoodMat);
      outer.castShadow = true;
      outer.userData = { frameId: cfg.id };
      fGroup.add(outer);

      const brass = new THREE.Mesh(new THREE.BoxGeometry(cfg.w + 0.06, cfg.h + 0.06, 0.072), brassTrimMat);
      brass.userData = { frameId: cfg.id };
      fGroup.add(brass);

      const passe = new THREE.Mesh(new THREE.BoxGeometry(cfg.w + 0.02, cfg.h + 0.02, 0.076), matBoardMat);
      passe.userData = { frameId: cfg.id };
      fGroup.add(passe);

      const defaultTex = createDefaultFrameTexture(cfg.title, cfg.subtitle, cfg.id);
      const artMat = new THREE.MeshStandardMaterial({
        map: defaultTex,
        roughness: 0.42,
      });
      const art = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w - 0.12, cfg.h - 0.12), artMat);
      art.position.z = 0.042;
      art.userData = { frameId: cfg.id };
      fGroup.add(art);

      this.interactiveTargets.push(outer, art);
      this.scene.add(fGroup);

      this.frameHandles.set(cfg.id, {
        id: cfg.id,
        mesh: art,
        mat: artMat,
        defaultTex,
        currentTex: null,
        currentUrl: null,
      });
    }
  }

  private buildBalconyAndMoon(aniso: number) {
    // Cedar balcony deck outside right glass doors (x = 5.2 to 8.6, z = -2.6 to 3.2)
    const deckTex = createDeckTexture(aniso);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.22, 5.9),
      new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.8 }),
    );
    deck.position.set(6.95, -0.11, 0.3);
    deck.receiveShadow = true;
    deck.userData = { walkSurface: true };
    this.scene.add(deck);
    this.walkableMeshes.push(deck);
    this.interactiveTargets.push(deck);

    // Wrought-iron balcony railing
    const ironMat = new THREE.MeshStandardMaterial({ color: '#1f232c', roughness: 0.42, metalness: 0.78 });
    const railH = 1.05;

    // East outer rail (x = 8.6)
    const eastTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 5.85), ironMat);
    eastTop.position.set(8.62, railH, 0.3);
    this.scene.add(eastTop);
    for (let z = -2.55; z <= 3.15; z += 0.38) {
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, railH, 6), ironMat);
      bal.position.set(8.62, railH / 2, z);
      this.scene.add(bal);
    }

    // North & South side rails
    for (const rz of [-2.58, 3.18]) {
      const sideTop = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.06, 0.08), ironMat);
      sideTop.position.set(6.92, railH, rz);
      this.scene.add(sideTop);
      for (let x = 5.45; x <= 8.55; x += 0.42) {
        const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, railH, 6), ironMat);
        bal.position.set(x, railH / 2, rz);
        this.scene.add(bal);
      }
    }

    // Delicate warm fairy string lights draped along the balcony handrail
    const bulbGeo = new THREE.SphereGeometry(0.032, 6, 6);
    const glowTex = createSoftGlowTexture();
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      const z = THREE.MathUtils.lerp(-2.5, 3.1, u);
      const y = railH - 0.08 - Math.abs(Math.sin(u * Math.PI * 3)) * 0.14;
      const bMat = new THREE.MeshStandardMaterial({
        color: '#ffebb8',
        emissive: '#ffcf7a',
        emissiveIntensity: 2.6,
        toneMapped: false,
      });
      this.balconyStringMats.push(bMat);
      const bulb = new THREE.Mesh(bulbGeo, bMat);
      bulb.position.set(8.56, y, z);
      this.scene.add(bulb);

      if (i % 2 === 0) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: '#ffd996',
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        sp.position.set(8.56, y, z);
        sp.scale.setScalar(0.28);
        this.scene.add(sp);
      }
    }

    // Plush cozy two-seater balcony couch facing the Full Moon & heart fireworks!
    const woodMat = new THREE.MeshStandardMaterial({ color: '#5c4030', roughness: 0.72 });
    const couchFabric = new THREE.MeshStandardMaterial({ color: '#e6dfd3', roughness: 0.92 });
    const couchBackFabric = new THREE.MeshStandardMaterial({ color: '#dbd2c3', roughness: 0.94 });
    const couch = new THREE.Group();
    couch.position.set(7.08, 0, 0.22);
    couch.rotation.y = Math.PI * 0.54 - Math.PI * 0.5;

    // Dark walnut base frame + tapered legs
    const cBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 1.88), woodMat);
    cBase.position.set(0, 0.22, 0);
    couch.add(cBase);
    for (const bx of [-0.31, 0.31]) {
      for (const bz of [-0.82, 0.82]) {
        const bLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.18, 10), woodMat);
        bLeg.position.set(bx, 0.09, bz);
        couch.add(bLeg);
      }
    }

    // Two plush seat cushions (top surface y ≈ 0.45)
    for (const cz of [-0.4, 0.4]) {
      const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.18, 0.78), couchFabric);
      seatCushion.position.set(0.04, 0.36, cz);
      seatCushion.receiveShadow = true;
      seatCushion.userData = { sofaTarget: 'balcony' };
      couch.add(seatCushion);
      this.interactiveTargets.push(seatCushion);
    }

    // Plush high angled backrest + two soft back cushions
    const backFrame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.66, 1.88), couchBackFabric);
    backFrame.position.set(-0.32, 0.62, 0);
    backFrame.rotation.z = 0.08;
    couch.add(backFrame);
    for (const cz of [-0.4, 0.4]) {
      const bc = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 0.74), couchFabric);
      bc.position.set(-0.21, 0.64, cz);
      bc.rotation.z = 0.12;
      couch.add(bc);
    }

    // Padded rolled cozy armrests
    for (const az of [-0.88, 0.88]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.34, 0.18), couchBackFabric);
      arm.position.set(0.02, 0.48, az);
      couch.add(arm);
    }

    // Lavender & Pink favorite-color plush throw pillows flanking the couple!
    const lavPillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.34, 0.34),
      new THREE.MeshStandardMaterial({ color: '#b799dc', roughness: 0.9 }),
    );
    lavPillow.position.set(-0.1, 0.58, -0.66);
    lavPillow.rotation.set(0.24, 0.35, 0.14);
    couch.add(lavPillow);

    const pinkPillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.34, 0.34),
      new THREE.MeshStandardMaterial({ color: '#ec8fb2', roughness: 0.9 }),
    );
    pinkPillow.position.set(-0.1, 0.58, 0.66);
    pinkPillow.rotation.set(-0.24, -0.35, 0.14);
    couch.add(pinkPillow);

    // Draped cozy lavender throw blanket over south armrest
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.05, 0.28),
      new THREE.MeshStandardMaterial({ color: '#a884d4', roughness: 0.92 }),
    );
    blanket.position.set(0.05, 0.66, 0.88);
    couch.add(blanket);
    const blanketDrop = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.32, 0.05),
      new THREE.MeshStandardMaterial({ color: '#a884d4', roughness: 0.92 }),
    );
    blanketDrop.position.set(0.05, 0.5, 0.99);
    couch.add(blanketDrop);

    this.scene.add(couch);

    // Side balcony wooden chairs flanking the loveseat
    for (const cz of [-1.45, 2.05]) {
      const chair = new THREE.Group();
      chair.position.set(7.55, 0, cz);
      chair.rotation.y = cz < 0 ? -0.9 : -2.2;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.54), woodMat);
      seat.position.y = 0.42;
      chair.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.5, 0.06), woodMat);
      back.position.set(0, 0.68, -0.24);
      chair.add(back);
      for (const lx of [-0.22, 0.22]) {
        for (const lz of [-0.22, 0.22]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.42, 6), woodMat);
          leg.position.set(lx, 0.21, lz);
          chair.add(leg);
        }
      }
      this.scene.add(chair);
    }

    // Lantern on balcony corner table
    const lTable = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.48, 12), woodMat);
    lTable.position.set(8.05, 0.24, -0.82);
    this.scene.add(lTable);
    const lanternGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: '#fff3cf', emissive: '#ffcf7d', emissiveIntensity: 2.2, roughness: 0.3 }),
    );
    lanternGlass.position.set(8.05, 0.59, -0.82);
    this.scene.add(lanternGlass);
    const lanternLight = new THREE.PointLight('#ffd28c', 1.6, 4.5, 1.8);
    lanternLight.position.set(8.05, 0.65, -0.82);
    this.scene.add(lanternLight);

    // Outdoor Snowy Winter Ground stretching softly into fog
    const snowGround = new THREE.Mesh(
      new THREE.CylinderGeometry(42, 42, 0.4, 36),
      new THREE.MeshStandardMaterial({ color: '#cfd9ec', roughness: 0.92 }),
    );
    snowGround.position.set(4, -2.55, -2);
    snowGround.receiveShadow = true;
    this.scene.add(snowGround);

    // Instanced Outdoor Snowy Pine Forest beyond the balcony
    const treeCount = 34;
    const pineGeo = new THREE.ConeGeometry(1.15, 4.4, 7);
    const pineMat = new THREE.MeshStandardMaterial({ color: '#243c47', roughness: 0.9 });
    const capGeo = new THREE.ConeGeometry(0.85, 1.9, 7);
    const capMat = new THREE.MeshStandardMaterial({ color: '#dce6f5', roughness: 0.88 });
    const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, treeCount);
    const capInst = new THREE.InstancedMesh(capGeo, capMat, treeCount);

    for (let i = 0; i < treeCount; i++) {
      const ang = THREE.MathUtils.lerp(-1.55, 1.45, i / (treeCount - 1)) + Math.sin(i * 7.1) * 0.1;
      const dist = 14 + (i % 5) * 4.2 + Math.cos(i * 3.7) * 1.8;
      const tx = Math.cos(ang) * dist + 2;
      const tz = Math.sin(ang) * dist - 1;
      const sc = 0.72 + ((i * 29) % 10) * 0.08;

      _tmpPos.set(tx, -2.35 + 2.1 * sc, tz);
      _tmpQuat.setFromEuler(_tmpEuler.set(0, i * 1.2, 0));
      _tmpScale.setScalar(sc);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      pineInst.setMatrixAt(i, _tmpMat);

      _tmpPos.set(tx, -2.35 + 3.45 * sc, tz);
      _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
      capInst.setMatrixAt(i, _tmpMat);
    }
    pineInst.computeBoundingSphere();
    capInst.computeBoundingSphere();
    this.scene.add(pineInst, capInst);

    // === HUGE LUMINOUS FULL MOON ===
    const moonTex = createMoonTexture(aniso);
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 32, 32),
      new THREE.MeshBasicMaterial({ map: moonTex, fog: false }),
    );
    moon.position.set(27, 9.8, -6.5);
    this.scene.add(moon);

    const moonHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createMoonHaloTexture(),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    moonHalo.position.copy(moon.position);
    moonHalo.scale.setScalar(13.5);
    this.scene.add(moonHalo);

    // Twinkling Starry Night Sky points
    const starCount = 280;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 38 + (i % 7) * 2.5;
      const theta = ((i * 137.508) % 360) * (Math.PI / 180);
      const phi = 0.14 + ((i * 31) % 100) * 0.011;
      starPositions[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r * 0.65 + 4;
      starPositions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r - 4;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: '#eef4ff', size: 0.24, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.85 }),
    );
    this.scene.add(starField);

    // Falling Snowflakes outside the balcony!
    const snowCount = 130;
    const flakeGeo = new THREE.SphereGeometry(0.036, 5, 5);
    const flakeMat = new THREE.MeshBasicMaterial({ color: '#f0f6ff', transparent: true, opacity: 0.85 });
    this.snowMesh = new THREE.InstancedMesh(flakeGeo, flakeMat, snowCount);
    this.snowMesh.frustumCulled = false;
    for (let i = 0; i < snowCount; i++) {
      this.snowFlakes.push({
        x: 5.5 + Math.random() * 14,
        y: Math.random() * 11,
        z: -9 + Math.random() * 18,
        speed: 0.55 + Math.random() * 0.75,
        drift: 0.18 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
        scale: 0.6 + Math.random() * 0.9,
      });
    }
    this.scene.add(this.snowMesh);
  }

  private buildCats() {
    // Cozy cat cushions stay on the floor while Mochi & Luna roam freely!
    const mochiCushion = createCatCushion('#b799dc');
    mochiCushion.position.set(-2.35, 0, 1.45);
    this.scene.add(mochiCushion);

    const lunaCushion = createCatCushion('#ec8fb2');
    lunaCushion.position.set(2.55, 0, -0.45);
    this.scene.add(lunaCushion);

    const mochi = createCat('mochi');
    mochi.group.position.set(-1.15, 0, 0.95);
    mochi.group.rotation.y = 0.65;
    mochi.group.traverse((c) => {
      c.userData = { catId: 'mochi' };
    });
    this.scene.add(mochi.group);
    this.catRigs.set('mochi', mochi);
    this.interactiveTargets.push(mochi.group);

    this.catRoam.set('mochi', {
      targetX: -2.15,
      targetZ: 1.55,
      pauseTimer: 1.6,
      walking: false,
      waypointIdx: 0,
      waypoints: [
        { x: -2.4, z: 1.35 },
        { x: -0.9, z: 1.85 },
        { x: 0.9, z: 1.6 },
        { x: -0.35, z: 0.45 },
        { x: -2.1, z: 0.15 },
      ],
    });

    const luna = createCat('luna');
    luna.group.position.set(2.55, 0, -0.45);
    luna.group.rotation.y = -0.75;
    luna.group.traverse((c) => {
      c.userData = { catId: 'luna' };
    });
    this.scene.add(luna.group);
    this.catRigs.set('luna', luna);
    this.interactiveTargets.push(luna.group);

    this.catRoam.set('luna', {
      targetX: 2.35,
      targetZ: 0.85,
      pauseTimer: 2.4,
      walking: false,
      waypointIdx: 0,
      waypoints: [
        { x: 2.55, z: -0.45 },
        { x: 2.85, z: 1.15 },
        { x: 1.75, z: 2.15 },
        { x: 3.45, z: 1.55 },
        { x: 1.25, z: 0.95 },
      ],
    });
  }

  public getCatPosition(id: CatId): { x: number; z: number } | null {
    const rig = this.catRigs.get(id);
    if (!rig) return null;
    return { x: rig.group.position.x, z: rig.group.position.z };
  }

  private buildHeartPool() {
    this.heartTex = createHeartTexture();
    for (let i = 0; i < 24; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.heartTex, transparent: true, opacity: 0, depthWrite: false }),
      );
      sprite.visible = false;
      this.scene.add(sprite);
      this.hearts.push({ sprite, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 1.5, active: false });
    }
  }

  public spawnHearts(x: number, y: number, z: number, count = 4) {
    let spawned = 0;
    for (const h of this.hearts) {
      if (h.active) continue;
      h.active = true;
      h.age = 0;
      h.maxAge = 1.25 + Math.random() * 0.55;
      h.vx = (Math.random() - 0.5) * 0.45;
      h.vy = 0.72 + Math.random() * 0.42;
      h.vz = (Math.random() - 0.5) * 0.45;
      h.sprite.position.set(x + (Math.random() - 0.5) * 0.35, y, z + (Math.random() - 0.5) * 0.35);
      h.sprite.scale.setScalar(0.18 + Math.random() * 0.08);
      h.sprite.material.opacity = 1;
      h.sprite.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private buildFireworkPool() {
    this.fireworkGlowTex = createSoftGlowTexture();
    const poolSize = 420;
    for (let i = 0; i < poolSize; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.fireworkGlowTex,
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.fireworks.push({
        sprite,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 2.2,
        baseScale: 0.5,
        active: false,
      });
    }

    this.fireworkLight = new THREE.PointLight('#ff96c4', 0, 28, 1.4);
    this.fireworkLight.position.set(18, 9.2, -3.5);
    this.scene.add(this.fireworkLight);

    this.fireworkSchedule = [
      { t: 0.55, x: 22.0, y: 6.4, z: -2.2, color: '#ff8cb8', scale: 0.18, pitch: 0.0 },
      { t: 1.55, x: 20.5, y: 8.1, z: -6.8, color: '#c9a6ff', scale: 0.2, pitch: 0.12 },
      { t: 2.55, x: 22.6, y: 6.8, z: 0.6, color: '#ffd978', scale: 0.17, pitch: -0.08 },
      { t: 3.65, x: 19.8, y: 8.8, z: -3.5, color: '#7cc8ff', scale: 0.21, pitch: 0.18 },
      { t: 4.75, x: 23.0, y: 6.2, z: -8.2, color: '#7ef2c4', scale: 0.18, pitch: -0.04 },
      { t: 5.85, x: 21.4, y: 7.4, z: -1.6, color: '#ff647d', scale: 0.22, pitch: 0.08 },
      { t: 6.85, x: 20.0, y: 7.2, z: -5.6, color: '#c9a6ff', scale: 0.19, pitch: 0.15 },
      { t: 7.45, x: 22.4, y: 8.5, z: -0.8, color: '#ff8cb8', scale: 0.21, pitch: 0.2 },
      { t: 8.15, x: 21.8, y: 8.9, z: -7.8, color: '#ffd978', scale: 0.22, pitch: 0.1 },
      { t: 8.95, x: 21.8, y: 7.3, z: -4.2, color: '#ff8cb8', scale: 0.25, pitch: 0.24 },
      { t: 9.35, x: 20.4, y: 7.9, z: -2.0, color: '#c9a6ff', scale: 0.2, pitch: -0.05 },
    ];
  }

  private buildHotAirBalloon() {
    this.balloonGroup = new THREE.Group();
    this.balloonGroup.position.set(16.5, 9.2, -14.5);
    this.scene.add(this.balloonGroup);

    // Woven wicker basket (floor top y = 0.08, rim top y = 1.0)
    const wickerMat = new THREE.MeshStandardMaterial({ color: '#7a5438', roughness: 0.88 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#4d3221', roughness: 0.65 });

    const basketFloor = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.12, 1.48), rimMat);
    basketFloor.position.y = 0.02;
    this.balloonGroup.add(basketFloor);

    const wallThick = 0.08;
    const wallH = 0.92;
    for (const wz of [-0.7, 0.7]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(2.24, wallH, wallThick), wickerMat);
      w.position.set(0, 0.08 + wallH / 2, wz);
      this.balloonGroup.add(w);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.07, 0.13), rimMat);
      rail.position.set(0, 0.08 + wallH, wz);
      this.balloonGroup.add(rail);
    }
    for (const wx of [-1.08, 1.08]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(wallThick, wallH, 1.48), wickerMat);
      w.position.set(wx, 0.08 + wallH / 2, 0);
      this.balloonGroup.add(w);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 1.54), rimMat);
      rail.position.set(wx, 0.08 + wallH, 0);
      this.balloonGroup.add(rail);
    }

    // Tiny warm fairy lights along the basket front rail
    const bulbGeo = new THREE.SphereGeometry(0.032, 6, 6);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffefcf',
      emissive: '#ffd27a',
      emissiveIntensity: 3.0,
      toneMapped: false,
    });
    for (let i = 0; i < 7; i++) {
      const bx = THREE.MathUtils.lerp(-0.92, 0.92, i / 6);
      const b = new THREE.Mesh(bulbGeo, bulbMat);
      b.position.set(bx, 1.04, 0.76);
      this.balloonGroup.add(b);
    }

    // 4 taut suspension ropes connecting basket to burner frame
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#c8b498', roughness: 0.85 });
    const corners: [number, number][] = [
      [-1.02, -0.64],
      [1.02, -0.64],
      [-1.02, 0.64],
      [1.02, 0.64],
    ];
    for (const [cx, cz] of corners) {
      const curve = new THREE.LineCurve3(
        new THREE.Vector3(cx, 1.0, cz),
        new THREE.Vector3(cx * 0.56, 2.85, cz * 0.56),
      );
      this.balloonGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 1, 0.022, 6, false), ropeMat));
    }

    // Brass burner ring & flickering amber burner flame illuminating the couple!
    const brassMat = new THREE.MeshStandardMaterial({ color: '#cfa462', metalness: 0.82, roughness: 0.28 });
    const burnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 8, 22), brassMat);
    burnerRing.rotation.x = Math.PI / 2;
    burnerRing.position.y = 2.68;
    this.balloonGroup.add(burnerRing);

    this.balloonFlameMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.56, 10),
      new THREE.MeshBasicMaterial({ color: '#ffbe55', transparent: true, opacity: 0.9 }),
    );
    this.balloonFlameMesh.position.y = 2.98;
    this.balloonGroup.add(this.balloonFlameMesh);

    this.balloonLight = new THREE.PointLight('#ffbb6e', 5.2, 9.5, 1.4);
    this.balloonLight.position.set(0, 2.45, 0.35);
    this.balloonGroup.add(this.balloonLight);

    // Striped Lavender / Pink / Cream / Gold Hot Air Balloon Envelope
    const stripeCanvas = document.createElement('canvas');
    stripeCanvas.width = 512;
    stripeCanvas.height = 256;
    const sctx = stripeCanvas.getContext('2d')!;
    const stripes = ['#b799dc', '#f6efe6', '#ec8fb2', '#f6efe6', '#d9b168', '#f6efe6', '#b799dc', '#ec8fb2'];
    const sw = stripeCanvas.width / stripes.length;
    stripes.forEach((col, i) => {
      sctx.fillStyle = col;
      sctx.fillRect(i * sw, 0, sw + 1, stripeCanvas.height);
    });
    // Subtle gold accent bands
    sctx.fillStyle = '#e5c176';
    sctx.fillRect(0, 122, stripeCanvas.width, 10);
    sctx.fillRect(0, 214, stripeCanvas.width, 10);
    const stripeTex = new THREE.CanvasTexture(stripeCanvas);
    stripeTex.colorSpace = THREE.SRGBColorSpace;

    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.55, 2.88),
      new THREE.Vector2(0.95, 3.35),
      new THREE.Vector2(1.75, 4.15),
      new THREE.Vector2(2.42, 5.15),
      new THREE.Vector2(2.58, 6.05),
      new THREE.Vector2(2.26, 6.95),
      new THREE.Vector2(1.52, 7.68),
      new THREE.Vector2(0.65, 8.12),
      new THREE.Vector2(0.0, 8.24),
    ];
    const envelopeGeo = new THREE.LatheGeometry(profile, 32);
    const envelopeMat = new THREE.MeshStandardMaterial({
      map: stripeTex,
      roughness: 0.72,
      emissive: '#ffd59a',
      emissiveMap: stripeTex,
      emissiveIntensity: 0.24,
    });
    const envelope = new THREE.Mesh(envelopeGeo, envelopeMat);
    this.balloonGroup.add(envelope);

    // Handheld Bouquet of Roses & Tulips wrapped in cream paper with a pink/lavender bow
    this.bouquetGroup = new THREE.Group();
    const wrapMat = new THREE.MeshStandardMaterial({ color: '#f2e6d5', roughness: 0.85 });
    const wrap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 12, 1, true), wrapMat);
    wrap.rotation.x = Math.PI;
    wrap.position.y = -0.02;
    this.bouquetGroup.add(wrap);

    const ribbon = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.018, 6, 14),
      new THREE.MeshStandardMaterial({ color: '#ec8fb2', roughness: 0.5 }),
    );
    ribbon.rotation.x = Math.PI / 2;
    ribbon.position.y = -0.06;
    this.bouquetGroup.add(ribbon);

    const stemMat = new THREE.MeshStandardMaterial({ color: '#2e6340', roughness: 0.82 });
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.14, 7), stemMat);
    leaf.position.y = 0.14;
    leaf.rotation.x = Math.PI;
    this.bouquetGroup.add(leaf);

    const blooms: { x: number; y: number; z: number; col: string }[] = [
      { x: 0, y: 0.22, z: 0, col: '#c92e46' },
      { x: -0.08, y: 0.2, z: 0.05, col: '#ec8fb2' },
      { x: 0.08, y: 0.2, z: 0.05, col: '#b799dc' },
      { x: -0.06, y: 0.19, z: -0.06, col: '#d4334b' },
      { x: 0.07, y: 0.2, z: -0.05, col: '#f29bc0' },
      { x: 0.0, y: 0.25, z: -0.02, col: '#b799dc' },
    ];
    for (const b of blooms) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.052, 10, 10),
        new THREE.MeshStandardMaterial({ color: b.col, roughness: 0.55 }),
      );
      m.position.set(b.x, b.y, b.z);
      this.bouquetGroup.add(m);
    }
    this.bouquetGroup.visible = false;
    this.balloonGroup.add(this.bouquetGroup);
  }

  private buildCouchTreatProps() {
    // 1. Two cozy ceramic coffee mugs (Lavender & Pink favorites!) with rising steam puffs
    const mugColors = ['#b799dc', '#ec8fb2'];
    mugColors.forEach((col, i) => {
      const mugGroup = new THREE.Group();
      const mugMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.32, metalness: 0.05 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.046, 0.105, 16), mugMat);
      mugGroup.add(body);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.052, 0.006, 6, 16),
        new THREE.MeshStandardMaterial({ color: '#f5efe6', roughness: 0.3 }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.052;
      mugGroup.add(rim);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0085, 8, 14, Math.PI * 1.15), mugMat);
      handle.position.set(0.05, 0.005, 0);
      handle.rotation.z = -Math.PI * 0.56;
      mugGroup.add(handle);
      const coffee = new THREE.Mesh(
        new THREE.CircleGeometry(0.047, 14),
        new THREE.MeshStandardMaterial({ color: '#3b2114', roughness: 0.22 }),
      );
      coffee.rotation.x = -Math.PI / 2;
      coffee.position.y = 0.046;
      mugGroup.add(coffee);

      const steams: { mesh: THREE.Mesh; offset: number }[] = [];
      for (let s = 0; s < 3; s++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.022, 8, 8),
          new THREE.MeshBasicMaterial({ color: '#fff8ee', transparent: true, opacity: 0.32, depthWrite: false }),
        );
        puff.position.set(0, 0.075 + s * 0.045, 0);
        mugGroup.add(puff);
        steams.push({ mesh: puff, offset: i * 1.3 + s * 0.9 });
      }
      this.treatMugSteams.push(steams);
      mugGroup.visible = false;
      this.scene.add(mugGroup);
      this.treatMugs.push(mugGroup);
    });

    // 2. White porcelain dessert plate with a layered strawberry-cream cake slice!
    this.cakePlateGroup = new THREE.Group();
    const porcelainMat = new THREE.MeshStandardMaterial({ color: '#f7f2eb', roughness: 0.28, metalness: 0.04 });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.108, 0.024, 24), porcelainMat);
    this.cakePlateGroup.add(plate);
    const goldRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.143, 0.0045, 6, 24),
      new THREE.MeshStandardMaterial({ color: '#d4ae6a', metalness: 0.85, roughness: 0.25 }),
    );
    goldRim.rotation.x = Math.PI / 2;
    goldRim.position.y = 0.011;
    this.cakePlateGroup.add(goldRim);

    const slice = new THREE.Group();
    slice.position.set(-0.01, 0.015, 0);
    const spongeMat = new THREE.MeshStandardMaterial({ color: '#f0cfa0', roughness: 0.85 });
    const creamMat = new THREE.MeshStandardMaterial({ color: '#fff6f0', roughness: 0.65 });
    const berryIcingMat = new THREE.MeshStandardMaterial({ color: '#ec8fb2', roughness: 0.55 });

    const wedgeGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.036, 3, 1, false, 0, Math.PI * 0.62);
    const bottomSponge = new THREE.Mesh(wedgeGeo, spongeMat);
    bottomSponge.position.y = 0.018;
    slice.add(bottomSponge);
    const creamLayer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.096, 0.096, 0.02, 3, 1, false, 0, Math.PI * 0.62),
      creamMat,
    );
    creamLayer.position.y = 0.046;
    slice.add(creamLayer);
    const topSponge = new THREE.Mesh(wedgeGeo, spongeMat);
    topSponge.position.y = 0.072;
    slice.add(topSponge);
    const frosting = new THREE.Mesh(
      new THREE.CylinderGeometry(0.097, 0.097, 0.018, 3, 1, false, 0, Math.PI * 0.62),
      berryIcingMat,
    );
    frosting.position.y = 0.098;
    slice.add(frosting);

    // Cream rosette + fresh red strawberry on top
    const rosette = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), creamMat);
    rosette.position.set(0.032, 0.114, 0.025);
    slice.add(rosette);
    const berry = new THREE.Mesh(
      new THREE.ConeGeometry(0.02, 0.042, 10),
      new THREE.MeshStandardMaterial({ color: '#cf2a41', roughness: 0.4 }),
    );
    berry.position.set(0.032, 0.138, 0.025);
    berry.rotation.z = 0.25;
    slice.add(berry);

    this.cakePlateGroup.add(slice);
    this.cakePlateGroup.visible = false;
    this.scene.add(this.cakePlateGroup);

    // 3. Warm ceramic pasta bowl with creamy tomato pasta swirls & fresh basil!
    this.pastaBowlGroup = new THREE.Group();
    const bowlMat = new THREE.MeshStandardMaterial({ color: '#f3ece2', roughness: 0.34 });
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.088, 0.068, 22), bowlMat);
    bowl.position.y = 0.03;
    this.pastaBowlGroup.add(bowl);

    const sauce = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.11, 0.022, 20),
      new THREE.MeshStandardMaterial({ color: '#d45a3d', roughness: 0.42 }),
    );
    sauce.position.y = 0.056;
    this.pastaBowlGroup.add(sauce);

    const noodleMat = new THREE.MeshStandardMaterial({ color: '#f4cf7a', roughness: 0.45 });
    for (let n = 0; n < 4; n++) {
      const swirl = new THREE.Mesh(
        new THREE.TorusGeometry(0.028 + (n % 2) * 0.022, 0.0085, 6, 14),
        noodleMat,
      );
      swirl.rotation.x = Math.PI / 2 + (n - 1.5) * 0.16;
      swirl.position.set((n - 1.5) * 0.028, 0.072 + (n % 2) * 0.008, Math.sin(n * 1.9) * 0.032);
      this.pastaBowlGroup.add(swirl);
    }

    const basilMat = new THREE.MeshStandardMaterial({ color: '#2e753b', roughness: 0.65 });
    for (let b = 0; b < 3; b++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.018, 7, 5), basilMat);
      leaf.scale.set(1.5, 0.25, 0.85);
      leaf.position.set(Math.cos(b * 2.1) * 0.038, 0.086, Math.sin(b * 2.1) * 0.038);
      leaf.rotation.y = b * 1.4;
      this.pastaBowlGroup.add(leaf);
    }

    this.pastaBowlGroup.visible = false;
    this.scene.add(this.pastaBowlGroup);

    // 4. Shared silver fork holding either a cake bite or a pasta swirl!
    this.treatForkGroup = new THREE.Group();
    const silverMat = new THREE.MeshStandardMaterial({ color: '#dce1e8', metalness: 0.92, roughness: 0.18 });
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.19), silverMat);
    this.treatForkGroup.add(handle);
    for (const tx of [-0.009, 0, 0.009]) {
      const tine = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.005, 0.045), silverMat);
      tine.position.set(tx, 0.002, 0.112);
      this.treatForkGroup.add(tine);
    }

    this.forkCakeBite = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, 0.034, 0.042),
      new THREE.MeshStandardMaterial({ color: '#f3d2a8', roughness: 0.7 }),
    );
    const biteFrosting = new THREE.Mesh(
      new THREE.BoxGeometry(0.046, 0.012, 0.044),
      new THREE.MeshStandardMaterial({ color: '#ec8fb2', roughness: 0.55 }),
    );
    biteFrosting.position.y = 0.02;
    this.forkCakeBite.add(biteFrosting);
    this.forkCakeBite.position.set(0, 0.018, 0.115);
    this.forkCakeBite.visible = false;
    this.treatForkGroup.add(this.forkCakeBite);

    this.forkPastaBite = new THREE.Group();
    const pBall = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 6, 12), noodleMat);
    pBall.rotation.x = Math.PI / 2;
    this.forkPastaBite.add(pBall);
    const pDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#d45a3d', roughness: 0.45 }),
    );
    pDot.position.y = 0.008;
    this.forkPastaBite.add(pDot);
    this.forkPastaBite.position.set(0, 0.016, 0.115);
    this.forkPastaBite.visible = false;
    this.treatForkGroup.add(this.forkPastaBite);

    this.treatForkGroup.visible = false;
    this.scene.add(this.treatForkGroup);
  }

  private hideAllTreatProps() {
    this.treatMugs.forEach((m) => (m.visible = false));
    this.cakePlateGroup.visible = false;
    this.pastaBowlGroup.visible = false;
    this.treatForkGroup.visible = false;
  }

  public startCouchTreat(payload: {
    treat: CouchTreat;
    feedMode: boolean;
    giverId: string;
    giverName: string;
    receiverId: string | null;
    receiverName: string | null;
    couchZone: CouchZone;
  }) {
    this.balloonActive = false;
    this.bouquetGroup.visible = false;
    this.celebrationActive = false;
    this.celebrationPhase = 'idle';
    this.tppMode = false;
    this.tppDragging = false;
    this.controls.enabled = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    this.activeTreat = {
      ...payload,
      time: 0,
      duration: payload.treat === 'coffee' ? 5.4 : payload.feedMode ? 7.6 : 4.9,
      fedFired: false,
      boyAteFired: false,
      coffeeSipFired: false,
    };

    // Frame the couch warmly so both partners, food props, and the bite handoff are crystal clear!
    if (payload.couchZone === 'balcony') {
      this.camGoalFov = 48;
      this.camGoalPos = new THREE.Vector3(8.55, 1.54, 1.38);
      this.camGoalTarget = new THREE.Vector3(7.04, 0.98, 0.22);
    } else {
      this.camGoalFov = 48;
      this.camGoalPos = new THREE.Vector3(1.0, 1.58, -0.05);
      this.camGoalTarget = new THREE.Vector3(1.0, 1.0, -2.32);
    }

    this.hideAllTreatProps();
    if (payload.treat === 'coffee') {
      this.callbacks.onTreatPhase?.('coffee', {
        treat: 'coffee',
        giverName: payload.giverName,
        receiverName: payload.receiverName,
      });
    } else if (payload.feedMode) {
      this.callbacks.onTreatPhase?.('feeding', {
        treat: payload.treat,
        giverName: payload.giverName,
        receiverName: payload.receiverName,
      });
    } else {
      this.callbacks.onTreatPhase?.('soloEating', {
        treat: payload.treat,
        giverName: payload.giverName,
        receiverName: null,
      });
    }
  }

  public stopCouchTreat() {
    if (!this.activeTreat) return;
    this.activeTreat = null;
    this.hideAllTreatProps();
    this.callbacks.onTreatPhase?.('done');
  }

  public focusCouch(zone: CouchZone) {
    this.celebrationActive = false;
    this.balloonActive = false;
    this.bouquetGroup.visible = false;
    this.tppMode = false;
    this.tppDragging = false;
    this.controls.enabled = true;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.camGoalFov = 48;
    if (zone === 'balcony') {
      this.camGoalPos = new THREE.Vector3(8.55, 1.54, 1.38);
      this.camGoalTarget = new THREE.Vector3(7.04, 0.98, 0.22);
    } else {
      this.camGoalPos = new THREE.Vector3(1.0, 1.58, -0.05);
      this.camGoalTarget = new THREE.Vector3(1.0, 1.0, -2.32);
    }
  }

  private spawnHeartFirework(
    cx: number,
    cy: number,
    cz: number,
    colorHex: string,
    scale: number,
    plane: 'yz' | 'xy' = 'yz',
  ) {
    const count = 34;
    let spawned = 0;
    const baseColor = new THREE.Color(colorHex);
    const accentWhite = new THREE.Color('#fff4fb');

    for (const fw of this.fireworks) {
      if (fw.active) continue;
      const u = (spawned / count) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(u), 3);
      const hy = 13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u);
      const spreadJitter = 0.92 + Math.random() * 0.16;

      fw.active = true;
      fw.age = 0;
      fw.maxAge = 2.05 + Math.random() * 0.65;
      if (plane === 'xy') {
        // Faces +Z toward the hot air balloon camera!
        fw.vx = hx * scale * spreadJitter * 0.95;
        fw.vy = hy * scale * spreadJitter * 0.95;
        fw.vz = (Math.random() - 0.5) * 0.45;
      } else {
        // Faces -X toward the balcony couch!
        fw.vx = (Math.random() - 0.5) * 0.45;
        fw.vy = hy * scale * spreadJitter * 0.95;
        fw.vz = -hx * scale * spreadJitter * 0.95;
      }
      fw.baseScale = 0.48 + Math.random() * 0.24;

      fw.sprite.position.set(cx, cy, cz);
      fw.sprite.scale.setScalar(fw.baseScale);
      const mixed = spawned % 5 === 0 ? accentWhite : baseColor;
      fw.sprite.material.color.copy(mixed);
      fw.sprite.material.opacity = 1;
      fw.sprite.visible = true;

      spawned++;
      if (spawned >= count) break;
    }

    this.fireworkLight.color.set(colorHex);
    this.fireworkLight.position.set(cx, cy, cz + (plane === 'xy' ? 1.5 : 0));
    this.fireworkLight.intensity = 9.5;
  }

  public startCelebration() {
    this.balloonActive = false;
    this.bouquetGroup.visible = false;
    this.stopCouchTreat();
    this.celebrationActive = true;
    this.celebrationTime = 0;
    this.celebrationPhase = 'fireworks';
    this.nextBurstIdx = 0;
    this.lightsOn = false;
    this.localWalkTarget = null;
    this.tppMode = false;
    this.tppDragging = false;
    this.tppUserOrbiting = false;
    this.controls.enabled = true;
    this.controls.maxPolarAngle = Math.PI * 0.72;
    this.camGoalFov = 60;
    // Composition framed so BOTH people seated together on the plush couch AND the moon + heart fireworks shine clearly!
    this.camGoalPos = new THREE.Vector3(5.38, 1.72, 1.75);
    this.camGoalTarget = new THREE.Vector3(19.5, 2.0, -5.2);
    this.callbacks.onCelebrationPhase?.('fireworks');
  }

  public stopCelebration() {
    if (!this.celebrationActive) return;
    this.celebrationActive = false;
    this.celebrationPhase = 'idle';
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.callbacks.onCelebrationPhase?.('done');
    this.setCameraPreset('tpp');
  }

  public startBalloonRide() {
    this.celebrationActive = false;
    this.celebrationPhase = 'idle';
    this.stopCouchTreat();
    this.callbacks.onCelebrationPhase?.('done');

    this.balloonActive = true;
    this.balloonTime = 0;
    this.balloonReceivedFired = false;
    this.balloonFollowupA = false;
    this.balloonFollowupB = false;
    this.localWalkTarget = null;
    this.tppMode = false;
    this.tppDragging = false;
    this.controls.enabled = true;
    this.controls.maxPolarAngle = Math.PI * 0.72;
    this.camGoalFov = 54;

    // Pick giver (boy preferred, else slot 0) and receiver (girl preferred, else slot 1)
    const list = Array.from(this.partnersData.values()).sort((a, b) => a.slot - b.slot);
    const boy = list.find((p) => p.gender === 'boy');
    const girl = list.find((p) => p.gender === 'girl');
    if (boy && girl) {
      this.balloonGiverId = boy.id;
      this.balloonReceiverId = girl.id;
    } else {
      this.balloonGiverId = list[0]?.id ?? null;
      this.balloonReceiverId = list[1]?.id ?? null;
    }

    const bx = 14.2;
    const by = 5.4;
    const bz = -1.6;
    this.balloonGroup.position.set(bx, by, bz);
    this.bouquetGroup.visible = true;
    this.bouquetGroup.position.set(-0.28, 0.96, 0.14);

    // Frame both partners in the wicker basket + right-side sky for the firework bursting beside her!
    this.camGoalPos = new THREE.Vector3(bx - 0.15, by + 1.5, bz + 5.15);
    this.camGoalTarget = new THREE.Vector3(bx + 0.55, by + 1.4, bz - 0.1);

    const giver = this.balloonGiverId ? this.partnersData.get(this.balloonGiverId) : null;
    const receiver = this.balloonReceiverId ? this.partnersData.get(this.balloonReceiverId) : null;
    this.callbacks.onBalloonPhase?.('riding', {
      giverName: giver?.name || 'Partner',
      receiverName: receiver?.name || 'Partner',
    });
  }

  public stopBalloonRide() {
    if (!this.balloonActive) return;
    this.balloonActive = false;
    this.bouquetGroup.visible = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.callbacks.onBalloonPhase?.('done');
    this.setCameraPreset('tpp');
  }

  public zoomCamera(delta: number) {
    if (this.tppMode && !this.lobbyMode && !this.celebrationActive && !this.balloonActive) {
      this.tppDist = THREE.MathUtils.clamp(this.tppDist + delta, 1.9, 3.85);
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    const len = offset.length();
    if (len < 0.01) return;
    const nextLen = THREE.MathUtils.clamp(len + delta * 1.4, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camGoalPos = null;
    this.controls.update();
  }

  public setLobbyMode(active: boolean) {
    this.lobbyMode = active;
    this.stopCouchTreat();
    if (!active) {
      this.celebrationActive = false;
      this.balloonActive = false;
      this.bouquetGroup.visible = false;
      this.celebrationPhase = 'idle';
      this.controls.maxPolarAngle = Math.PI * 0.49;
      this.tppMode = true;
      this.tppUserOrbiting = false;
      this.setCameraPreset('tpp');
    } else {
      this.celebrationActive = false;
      this.balloonActive = false;
      this.bouquetGroup.visible = false;
      this.tppMode = false;
      this.controls.enabled = true;
      this.camGoalFov = 48;
    }
  }

  public setCameraPreset(preset: CameraPreset) {
    this.celebrationActive = false;
    this.balloonActive = false;
    this.bouquetGroup.visible = false;
    this.stopCouchTreat();
    this.celebrationPhase = 'idle';
    this.controls.maxPolarAngle = Math.PI * 0.49;
    if (preset === 'tpp') {
      this.tppMode = true;
      this.tppUserOrbiting = false;
      this.tppDragging = false;
      this.tppPitch = 0.12;
      this.camGoalFov = 58;
      this.controls.enabled = false;
      if (this.myId) {
        const me = this.partnersData.get(this.myId);
        if (me) this.tppYaw = me.rotY;
      }
      this.camGoalPos = null;
      this.camGoalTarget = null;
      return;
    }
    this.tppMode = false;
    this.tppUserOrbiting = false;
    this.tppDragging = false;
    this.controls.enabled = true;
    this.camGoalFov = 48;
    const p = CAMERA_PRESETS[preset];
    this.camGoalPos = p.pos.clone();
    this.camGoalTarget = p.target.clone();
  }

  public applyRoomSnapshot(snapshot: RoomSnapshot, myId: string | null) {
    this.myId = myId;
    this.lightsOn = snapshot.lightsOn;
    this.snowing = snapshot.snowing;

    // Sync partners
    const aliveIds = new Set(snapshot.partners.map((p) => p.id));
    for (const [id, rig] of this.avatarRigs.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(rig.root);
        this.avatarRigs.delete(id);
        this.partnersData.delete(id);
      }
    }
    for (const p of snapshot.partners) {
      this.upsertPartner(p);
    }

    // Sync cats
    for (const cat of snapshot.cats) {
      this.updateCatState(cat, false);
    }

    // Sync wall frames
    for (const frame of snapshot.frames) {
      this.updateFrame(frame);
    }

    if (this.myId) {
      const me = this.partnersData.get(this.myId);
      if (me) this.tppYaw = me.rotY;
    }
  }

  public upsertPartner(p: PartnerState) {
    const prev = this.partnersData.get(p.id);
    this.partnersData.set(p.id, { ...p });

    let rig = this.avatarRigs.get(p.id);
    const appHash = JSON.stringify(p.appearance);
    if (!rig || rig.appearanceHash !== appHash || rig.nameHash !== p.name) {
      if (rig) {
        this.scene.remove(rig.root);
        this.interactiveTargets = this.interactiveTargets.filter((t) => t !== rig!.root);
      }
      rig = buildAvatarRig(p.name, p.appearance);
      rig.root.position.set(p.x, 0, p.z);
      rig.root.rotation.y = p.rotY;
      rig.root.traverse((c) => {
        c.userData = { partnerId: p.id };
      });
      this.scene.add(rig.root);
      this.avatarRigs.set(p.id, rig);
      this.interactiveTargets.push(rig.root);
    }

    if (prev && prev.pose !== 'cuddling' && p.pose === 'cuddling') {
      this.spawnHearts(p.x, 1.05, p.z, 5);
    }
  }

  public removePartner(partnerId: string) {
    const rig = this.avatarRigs.get(partnerId);
    if (rig) {
      this.scene.remove(rig.root);
      this.interactiveTargets = this.interactiveTargets.filter((t) => t !== rig.root);
      this.avatarRigs.delete(partnerId);
    }
    this.partnersData.delete(partnerId);
  }

  public triggerPatEffect(fromId: string, toId: string | null, partners?: PartnerState[]) {
    if (partners) {
      for (const up of partners) {
        this.upsertPartner(up);
      }
    }
    this.localWalkTarget = null;
    this.patTimers.set(fromId, 1.8);
    if (toId) {
      this.receivedPatTimers.set(toId, 1.8);
      this.interactionPair = { a: fromId, b: toId };
      const a = this.partnersData.get(fromId);
      const b = this.partnersData.get(toId);
      if (a && b) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        if (Math.hypot(dx, dz) > 0.001) {
          a.rotY = Math.atan2(dx, dz);
          b.rotY = Math.atan2(-dx, -dz);
        }
        this.spawnHearts(b.x, 1.72, b.z, 6);
      }
    } else {
      const from = this.partnersData.get(fromId);
      if (from) this.spawnHearts(from.x, 1.72, from.z, 4);
    }
  }

  public triggerKissEffect(fromId: string, toId: string | null, partners?: PartnerState[]) {
    if (partners) {
      for (const up of partners) {
        this.upsertPartner(up);
      }
    }
    this.localWalkTarget = null;
    this.kissTimers.set(fromId, 2.8);
    this.kissHeartCooldown = 0;
    if (toId) {
      this.kissTimers.set(toId, 2.8);
      this.interactionPair = { a: fromId, b: toId };
      const a = this.partnersData.get(fromId);
      const b = this.partnersData.get(toId);
      if (a && b) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        if (Math.hypot(dx, dz) > 0.001) {
          a.rotY = Math.atan2(dx, dz);
          b.rotY = Math.atan2(-dx, -dz);
        }
        this.spawnHearts((a.x + b.x) * 0.5, 1.62, (a.z + b.z) * 0.5, 8);
      }
    } else {
      const from = this.partnersData.get(fromId);
      if (from) this.spawnHearts(from.x, 1.65, from.z, 5);
    }
  }

  public triggerHugEffect(fromId: string, toId: string | null, partners?: PartnerState[]) {
    if (partners) {
      for (const up of partners) {
        this.upsertPartner(up);
      }
    }
    this.localWalkTarget = null;
    this.hugTimers.set(fromId, 3.2);
    this.hugHeartCooldown = 0;
    if (toId) {
      this.hugTimers.set(toId, 3.2);
      this.interactionPair = { a: fromId, b: toId };
      const a = this.partnersData.get(fromId);
      const b = this.partnersData.get(toId);
      if (a && b) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        if (Math.hypot(dx, dz) > 0.001) {
          a.rotY = Math.atan2(dx, dz);
          b.rotY = Math.atan2(-dx, -dz);
        }
        this.spawnHearts((a.x + b.x) * 0.5, 1.56, (a.z + b.z) * 0.5, 7);
      }
    } else {
      const from = this.partnersData.get(fromId);
      if (from) this.spawnHearts(from.x, 1.58, from.z, 4);
    }
  }

  public updateCatState(cat: CatState, celebrate = true) {
    const rig = this.catRigs.get(cat.id);
    if (!rig) return;
    if (celebrate && cat.purrNonce !== rig.lastNonce) {
      rig.happyTimer = 2.6;
      this.spawnHearts(rig.group.position.x, 0.72, rig.group.position.z, 5);
    }
    rig.lastNonce = cat.purrNonce;
  }

  public setLightsOn(on: boolean) {
    this.lightsOn = on;
  }

  public setSnowing(snowing: boolean) {
    this.snowing = snowing;
  }

  public setJoystickInput(strafe: number, forward: number) {
    this.joyStrafe = THREE.MathUtils.clamp(strafe, -1, 1);
    this.joyForward = THREE.MathUtils.clamp(forward, -1, 1);
  }

  public updateFrame(frame: WallFrameState) {
    const handle = this.frameHandles.get(frame.id);
    if (!handle) return;
    if (handle.currentUrl === frame.imageDataUrl) return;
    handle.currentUrl = frame.imageDataUrl;

    if (!frame.imageDataUrl) {
      if (handle.currentTex) {
        handle.currentTex.dispose();
        handle.currentTex = null;
      }
      handle.mat.map = handle.defaultTex;
      handle.mat.needsUpdate = true;
      return;
    }

    this.textureLoader.load(
      frame.imageDataUrl,
      (tex) => {
        if (handle.currentUrl !== frame.imageDataUrl) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
        if (handle.currentTex) handle.currentTex.dispose();
        handle.currentTex = tex;
        handle.mat.map = tex;
        handle.mat.needsUpdate = true;
      },
      undefined,
      () => {},
    );
  }

  public walkMyAvatarTo(x: number, z: number) {
    if (!this.myId) return;
    const clamped = this.clampToWalkable(x, z);
    this.localWalkTarget = clamped;
  }

  public goToBalcony() {
    if (!this.myId) return;
    const me = this.partnersData.get(this.myId);
    const targetZ = me?.slot === 0 ? 0.25 : 1.15;
    this.localWalkTarget = { x: 7.35, z: targetZ };
    this.setCameraPreset('balcony');
  }

  private clampToWalkable(x: number, z: number): { x: number; z: number } {
    // Allow walking smoothly through doorway between room & balcony
    if (x > WALK_BOUNDS.roomMaxX && z >= -0.35 && z <= 2.25) {
      return {
        x: THREE.MathUtils.clamp(x, WALK_BOUNDS.roomMaxX, WALK_BOUNDS.balconyMaxX),
        z: THREE.MathUtils.clamp(z, WALK_BOUNDS.balconyMinZ, WALK_BOUNDS.balconyMaxZ),
      };
    }
    if (x > WALK_BOUNDS.balconyMinX - 0.3) {
      return {
        x: THREE.MathUtils.clamp(x, WALK_BOUNDS.balconyMinX, WALK_BOUNDS.balconyMaxX),
        z: THREE.MathUtils.clamp(z, WALK_BOUNDS.balconyMinZ, WALK_BOUNDS.balconyMaxZ),
      };
    }
    return {
      x: THREE.MathUtils.clamp(x, WALK_BOUNDS.roomMinX, WALK_BOUNDS.roomMaxX),
      z: THREE.MathUtils.clamp(z, WALK_BOUNDS.roomMinZ, WALK_BOUNDS.roomMaxZ),
    };
  }

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.keysDown.add(e.code);
  }

  private handlePointerUp(e: PointerEvent) {
    if (this.lobbyMode || !this.myId) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 6) return; // User was orbiting camera

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.interactiveTargets, true);
    if (hits.length === 0) return;

    const hit = hits[0];
    const data = hit.object.userData;

    if (data.frameId) {
      this.callbacks.onFrameClick(data.frameId as FrameId);
      return;
    }
    if (data.catId) {
      this.callbacks.onCatClick(data.catId as CatId);
      return;
    }
    if (data.partnerId && data.partnerId !== this.myId) {
      this.callbacks.onPartnerClick(data.partnerId as string);
      return;
    }
    if (data.bedTarget) {
      this.callbacks.onBedClick();
      return;
    }
    if (data.sofaTarget) {
      this.callbacks.onSofaClick?.(data.sofaTarget as CouchZone);
      return;
    }
    if (data.walkSurface) {
      this.walkMyAvatarTo(hit.point.x, hit.point.z);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    this.elapsed += dt;

    this.updateScene(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateScene(dt: number) {
    // Smooth FOV interpolation (58° Fortnite TPP vs 48° room presets vs 60° fireworks celebration)
    if (Math.abs(this.camera.fov - this.camGoalFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.camGoalFov, 5.5, dt);
      this.camera.updateProjectionMatrix();
    }

    // 1. Camera choreography: enclosed cozy lobby pan OR Fortnite Battle Royale over-the-right-shoulder TPP OR preset!
    if (this.lobbyMode && !this.camGoalPos) {
      const sway = Math.sin(this.elapsed * 0.16) * 1.15;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, -0.35 + sway, 2, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 2.25 + Math.cos(this.elapsed * 0.14) * 0.12, 2, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, 2.95, 2, dt);
      this.controls.target.set(0.35, 1.12, -1.45);
      this.controls.update();
    } else if (this.tppMode && this.myId) {
      const me = this.partnersData.get(this.myId);
      if (me && me.pose !== 'cuddling' && me.pose !== 'sitting') {
        const rightOffset = 0.58;
        const shoulderHeight = 1.44;
        const backDist = this.tppDist;

        const fwdX = Math.sin(this.tppYaw);
        const fwdZ = Math.cos(this.tppYaw);
        // Right vector in Three.js right-handed Y-up: forward × up = (-fwdZ, fwdX)
        const rightX = -fwdZ;
        const rightZ = fwdX;

        const cosPitch = Math.cos(this.tppPitch);
        const dirX = fwdX * cosPitch;
        const dirY = -Math.sin(this.tppPitch);
        const dirZ = fwdZ * cosPitch;

        const pivotX = me.x + rightX * rightOffset;
        const pivotY = shoulderHeight;
        const pivotZ = me.z + rightZ * rightOffset;

        let desiredX = pivotX - dirX * backDist;
        let desiredY = pivotY - dirY * backDist;
        let desiredZ = pivotZ - dirZ * backDist;

        // Spring-arm wall collision clamp inside the enclosed room (letting camera pass cleanly through the balcony door)
        const dx = desiredX - pivotX;
        const dy = desiredY - pivotY;
        const dz = desiredZ - pivotZ;
        let tMax = 1.0;
        const clampAxis = (orig: number, delta: number, minB: number, maxB: number) => {
          if (Math.abs(delta) < 1e-4) return;
          if (delta < 0) tMax = Math.min(tMax, (minB - orig) / delta);
          if (delta > 0) tMax = Math.min(tMax, (maxB - orig) / delta);
        };

        if (me.x <= 5.2) {
          clampAxis(pivotX, dx, -4.92, 4.92);
          clampAxis(pivotZ, dz, -3.32, 3.32);
          clampAxis(pivotY, dy, 0.35, 3.35);
        } else {
          clampAxis(pivotX, dx, 5.28, 8.45);
          clampAxis(pivotZ, dz, -2.38, 2.98);
          clampAxis(pivotY, dy, 0.35, 5.6);
        }
        tMax = THREE.MathUtils.clamp(tMax, 0.24, 1.0);
        desiredX = pivotX + dx * tMax;
        desiredY = pivotY + dy * tMax;
        desiredZ = pivotZ + dz * tMax;

        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredX, 11, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredY, 11, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredZ, 11, dt);

        const lookX = pivotX + dirX * 4.5;
        const lookY = pivotY + dirY * 4.5;
        const lookZ = pivotZ + dirZ * 4.5;
        this.controls.target.set(lookX, lookY, lookZ);
        this.camera.lookAt(lookX, lookY, lookZ);
      } else {
        this.controls.update();
      }
    } else if (this.camGoalPos && this.camGoalTarget) {
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camGoalPos.x, 4.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camGoalPos.y, 4.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camGoalPos.z, 4.5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camGoalTarget.x, 4.5, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camGoalTarget.y, 4.5, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camGoalTarget.z, 4.5, dt);
      if (this.camera.position.distanceTo(this.camGoalPos) < 0.04) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
      }
      this.controls.update();
    } else {
      this.controls.update();
    }

    // 2. Smooth Lights ON / OFF transition — when OFF, deeply dark cozy room so ONLY Christmas tree lights & moon shine!
    const targetMix = this.lightsOn ? 1 : 0;
    this.lightMix = THREE.MathUtils.damp(this.lightMix, targetMix, 4.2, dt);

    this.keyLight.intensity = THREE.MathUtils.lerp(0.0, 1.15, this.lightMix);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.032, 0.68, this.lightMix);
    this.moonLight.intensity = THREE.MathUtils.lerp(0.24, 0.85, this.lightMix);
    this.fillLight.intensity = THREE.MathUtils.lerp(0.0, 9.2, this.lightMix);
    this.bedsideLightL.intensity = THREE.MathUtils.lerp(0.0, 2.4, this.lightMix);
    this.bedsideLightR.intensity = THREE.MathUtils.lerp(0.0, 2.4, this.lightMix);
    this.floorLampLight.intensity = THREE.MathUtils.lerp(0.0, 4.2, this.lightMix);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.035, 0.65, this.lightMix);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.8, 1.08, this.lightMix);

    this.floorLampBulbMat.emissiveIntensity = THREE.MathUtils.lerp(0.0, 1.5, this.lightMix);
    this.ceilingLampBulbMat.emissiveIntensity = THREE.MathUtils.lerp(0.0, 2.0, this.lightMix);
    this.bedsideBulbMats.forEach((m) => {
      m.emissiveIntensity = THREE.MathUtils.lerp(0.0, 1.4, this.lightMix);
    });

    // Christmas tree lights shine brilliantly when room lights are OFF!
    this.treeHandle.updateLights(this.elapsed, this.lightMix < 0.35);

    // Subtle balcony string lights & fireplace embers
    this.balconyStringMats.forEach((m, i) => {
      const tw = 0.78 + 0.22 * Math.sin(this.elapsed * 2.5 + i);
      m.emissiveIntensity = (this.lightMix < 0.35 ? 3.2 : 1.9) * tw;
    });

    const flicker = 0.88 + 0.18 * Math.sin(this.elapsed * 11.2) * Math.cos(this.elapsed * 5.7);
    this.hearthLight.intensity = (this.lightMix < 0.35 ? 1.2 : 3.4) * flicker;
    this.fireFlames.forEach((fl, i) => {
      fl.scale.y = 0.84 + 0.34 * Math.sin(this.elapsed * (8.5 + i * 2.1) + i * 1.4);
      fl.scale.x = 0.9 + 0.15 * Math.cos(this.elapsed * 6.8 + i);
      fl.rotation.z = Math.sin(this.elapsed * (5.2 + i) + i) * 0.12;
    });
    this.fireGlowSprite.material.opacity = (this.lightMix < 0.35 ? 0.85 : 0.62) * (0.9 + 0.1 * flicker);
    this.fireGlowSprite.scale.setScalar((this.lightMix < 0.35 ? 1.55 : 1.25) * (0.94 + 0.06 * flicker));
    for (const em of this.fireEmbers) {
      const t = (this.elapsed * em.speed + em.phase) % 1;
      em.mesh.position.y = 0.16 + t * 0.72;
      em.mesh.position.z = em.baseZ + Math.sin(this.elapsed * 4.5 + em.phase) * 0.05;
      (em.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.95;
    }

    // Hot cocoa rising steam puffs
    for (const sp of this.steamPuffs) {
      const t = ((this.elapsed * 0.45 + sp.offset) % 1);
      sp.mesh.position.y = sp.baseY + t * 0.24;
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.26;
      sp.mesh.scale.setScalar(0.8 + t * 0.9);
    }

    // 3. Local avatar keyboard & click-to-walk movement (strictly relative to character facing / tppYaw)
    if (!this.lobbyMode && this.myId) {
      const me = this.partnersData.get(this.myId);
      if (me && me.pose !== 'cuddling') {
        const hasTurnLeft = this.keysDown.has('KeyQ');
        const hasTurnRight = this.keysDown.has('KeyE');
        let forwardInput =
          (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0) -
          (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0);
        let strafeInput =
          (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
          (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);

        if (Math.abs(this.joyForward) > 0.01 || Math.abs(this.joyStrafe) > 0.01) {
          forwardInput = this.joyForward;
          strafeInput = this.joyStrafe;
        }

        let moved = false;
        if (hasTurnLeft || hasTurnRight) {
          const turnSpeed = 2.1;
          this.tppYaw += ((hasTurnLeft ? 1 : 0) - (hasTurnRight ? 1 : 0)) * turnSpeed * dt;
          if (me.pose !== 'sitting') {
            me.rotY = this.tppYaw;
            moved = true;
          }
        }

        if (forwardInput !== 0 || strafeInput !== 0) {
          if (this.celebrationActive) this.stopCelebration();
          if (this.activeTreat) this.stopCouchTreat();
          if (me.pose === 'sitting') me.pose = me.x >= 5.0 ? 'balcony' : 'idle';
          this.localWalkTarget = null;

          // Lock movement basis yaw while keys are held so turning the character & camera never spins inputs
          if (this.moveBasisYaw === null) {
            this.moveBasisYaw = this.tppMode ? this.tppYaw : me.rotY;
          }
          const basisYaw = this.moveBasisYaw;
          const fwdX = Math.sin(basisYaw);
          const fwdZ = Math.cos(basisYaw);
          // Screen-right in right-handed Y-up: forward × up = (-fwdZ, fwdX)
          const rightX = -fwdZ;
          const rightZ = fwdX;

          const moveX = fwdX * forwardInput + rightX * strafeInput;
          const moveZ = fwdZ * forwardInput + rightZ * strafeInput;
          const len = Math.hypot(moveX, moveZ) || 1;
          const speed = 2.65;
          const next = this.clampToWalkable(me.x + (moveX / len) * speed * dt, me.z + (moveZ / len) * speed * dt);
          me.x = next.x;
          me.z = next.z;

          // Turn the character model smoothly to face the actual movement direction (e.g., turns backward on S!)
          const targetCharYaw = Math.atan2(moveX, moveZ);
          let charDelta = targetCharYaw - me.rotY;
          while (charDelta > Math.PI) charDelta -= Math.PI * 2;
          while (charDelta < -Math.PI) charDelta += Math.PI * 2;
          me.rotY += charDelta * Math.min(1, dt * 13);

          // Camera smoothly follows behind the character's new facing direction without disrupting held-key direction
          if (this.tppMode && !this.tppDragging) {
            let camDelta = targetCharYaw - this.tppYaw;
            while (camDelta > Math.PI) camDelta -= Math.PI * 2;
            while (camDelta < -Math.PI) camDelta += Math.PI * 2;
            this.tppYaw += camDelta * Math.min(1, dt * 2.8);
          }

          me.pose = 'walking';
          moved = true;
        } else {
          this.moveBasisYaw = null;
          if (this.localWalkTarget) {
            const dx = this.localWalkTarget.x - me.x;
            const dz = this.localWalkTarget.z - me.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.08) {
              this.localWalkTarget = null;
              me.pose = me.x > 5.3 ? 'balcony' : 'idle';
              if (me.x > 6.8) {
                me.rotY = Math.PI * 0.54; // Face the full moon!
                this.tppYaw = me.rotY;
              }
              moved = true;
            } else {
              const step = Math.min(dist, 2.8 * dt);
              me.x += (dx / dist) * step;
              me.z += (dz / dist) * step;
              const walkYaw = Math.atan2(dx, dz);
              let charDelta = walkYaw - me.rotY;
              while (charDelta > Math.PI) charDelta -= Math.PI * 2;
              while (charDelta < -Math.PI) charDelta += Math.PI * 2;
              me.rotY += charDelta * Math.min(1, dt * 12);
              // Smoothly swing TPP camera yaw behind the avatar's new facing angle
              let delta = walkYaw - this.tppYaw;
              while (delta > Math.PI) delta -= Math.PI * 2;
              while (delta < -Math.PI) delta += Math.PI * 2;
              this.tppYaw += delta * Math.min(1, dt * 4.5);
              me.pose = 'walking';
              moved = true;
            }
          } else {
            if (me.pose === 'walking') {
              me.pose = me.x > 5.3 ? 'balcony' : 'idle';
              moved = true;
            }
            // Gently finish aligning the camera behind the character's facing direction when stopped
            if (this.tppMode && !this.tppDragging && me.pose !== 'sitting') {
              let camDelta = me.rotY - this.tppYaw;
              while (camDelta > Math.PI) camDelta -= Math.PI * 2;
              while (camDelta < -Math.PI) camDelta += Math.PI * 2;
              if (Math.abs(camDelta) > 0.004) {
                this.tppYaw += camDelta * Math.min(1, dt * 3.8);
              }
            }
          }
        }

        if (moved && performance.now() - this.lastMoveSend > 75) {
          this.lastMoveSend = performance.now();
          this.callbacks.onMove(me.x, me.z, me.rotY, me.pose);
        }
      }
    }

    // 4. Update Avatar Rigs (walking swing, cuddling together in bed, patting, kissing, petting!)
    // Lock both partners to face directly toward each other whenever kissing or patting!
    if (this.interactionPair) {
      const pa = this.partnersData.get(this.interactionPair.a);
      const pb = this.partnersData.get(this.interactionPair.b);
      const activePair =
        (this.patTimers.get(this.interactionPair.a) ?? 0) > 0 ||
        (this.receivedPatTimers.get(this.interactionPair.b) ?? 0) > 0 ||
        (this.kissTimers.get(this.interactionPair.a) ?? 0) > 0 ||
        (this.kissTimers.get(this.interactionPair.b) ?? 0) > 0 ||
        (this.hugTimers.get(this.interactionPair.a) ?? 0) > 0 ||
        (this.hugTimers.get(this.interactionPair.b) ?? 0) > 0;
      if (pa && pb && activePair) {
        const dx = pb.x - pa.x;
        const dz = pb.z - pa.z;
        if (Math.hypot(dx, dz) > 0.001) {
          pa.rotY = Math.atan2(dx, dz);
          pb.rotY = Math.atan2(-dx, -dz);
        }
        if ((this.kissTimers.get(this.interactionPair.a) ?? 0) > 0) {
          this.kissHeartCooldown -= dt;
          if (this.kissHeartCooldown <= 0) {
            this.kissHeartCooldown = 0.55;
            this.spawnHearts((pa.x + pb.x) * 0.5, 1.62, (pa.z + pb.z) * 0.5, 2);
          }
        } else if ((this.hugTimers.get(this.interactionPair.a) ?? 0) > 0) {
          this.hugHeartCooldown -= dt;
          if (this.hugHeartCooldown <= 0) {
            this.hugHeartCooldown = 0.65;
            this.spawnHearts((pa.x + pb.x) * 0.5, 1.56, (pa.z + pb.z) * 0.5, 2);
          }
        }
      } else if (!activePair) {
        this.interactionPair = null;
      }
    }

    let cuddlingPartners = 0;
    for (const [id, p] of this.partnersData.entries()) {
      const rig = this.avatarRigs.get(id);
      if (!rig) continue;

      const patT = Math.max(0, (this.patTimers.get(id) ?? 0) - dt);
      this.patTimers.set(id, patT);
      const recvPatT = Math.max(0, (this.receivedPatTimers.get(id) ?? 0) - dt);
      this.receivedPatTimers.set(id, recvPatT);
      const prevKissT = this.kissTimers.get(id) ?? 0;
      const kissT = Math.max(0, prevKissT - dt);
      this.kissTimers.set(id, kissT);
      if (prevKissT > 0 && kissT === 0 && p.pose === 'kissing') {
        p.pose = p.x > 5.3 ? 'balcony' : 'idle';
      }
      const prevHugT = this.hugTimers.get(id) ?? 0;
      const hugT = Math.max(0, prevHugT - dt);
      this.hugTimers.set(id, hugT);
      if (prevHugT > 0 && hugT === 0 && p.pose === 'hugging') {
        p.pose = p.x > 5.3 ? 'balcony' : 'idle';
      }
      const petT = Math.max(0, (this.petTimers.get(id) ?? 0) - dt);
      this.petTimers.set(id, petT);

      // Smooth position
      rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, p.x, 9, dt);
      rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, p.z, 9, dt);
      rig.root.rotation.y = p.rotY;

      const isHappy =
        p.pose === 'cuddling' ||
        p.pose === 'sitting' ||
        p.pose === 'balloon' ||
        p.pose === 'kissing' ||
        p.pose === 'hugging' ||
        kissT > 0 ||
        hugT > 0 ||
        patT > 0 ||
        recvPatT > 0 ||
        petT > 0;
      rig.faceMat.map = isHappy ? rig.faceTexHappy : rig.faceTexNormal;

      if (p.pose === 'balloon' && this.balloonActive) {
        // Stand inside the floating hot air balloon basket facing each other!
        const isGiver = id === this.balloonGiverId || (!this.balloonReceiverId && p.slot === 0);
        const localX = !this.balloonReceiverId ? 0 : isGiver ? -0.56 : 0.56;
        const bx = this.balloonGroup.position.x + localX;
        const by = this.balloonGroup.position.y + 0.08;
        const bz = this.balloonGroup.position.z + 0.06;

        rig.root.position.set(bx, by, bz);
        rig.root.rotation.y = !this.balloonReceiverId ? 0 : isGiver ? Math.PI * 0.5 : -Math.PI * 0.5;
        rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0, 8, dt);
        rig.bodyPivot.rotation.z = THREE.MathUtils.damp(rig.bodyPivot.rotation.z, 0, 8, dt);
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.nameSprite.position.y = 1.88;

        // Choreographed flower handoff animation!
        const t = this.balloonTime;
        const offerProg = THREE.MathUtils.clamp((t - 2.0) / 1.8, 0, 1);
        const received = t >= 4.2;

        if (isGiver) {
          const armRaise = received
            ? THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.35, 5, dt)
            : THREE.MathUtils.lerp(-0.45, -1.28, offerProg);
          rig.rightArm.rotation.x = armRaise;
          rig.leftArm.rotation.x = armRaise * 0.88;
          rig.headGroup.rotation.z = Math.sin(this.elapsed * 1.3) * 0.03;
        } else {
          // Receiver (Girl) reaches happily for the flowers and cradles them joyfully after t=4.2s!
          const armRaise = received
            ? -0.95 + Math.sin(this.elapsed * 3.0) * 0.06
            : THREE.MathUtils.lerp(-0.2, -1.18, offerProg);
          rig.rightArm.rotation.x = armRaise;
          rig.leftArm.rotation.x = armRaise;
          rig.headGroup.rotation.z = received
            ? Math.sin(this.elapsed * 2.2) * 0.08
            : Math.sin(this.elapsed * 1.2) * 0.03;
        }
      } else if (p.pose === 'cuddling') {
        cuddlingPartners++;
        // Surgical non-clipping cuddle pose: heads rest cleanly ON TOP of pillows (z=-2.75, y=0.88)
        // while feet sit inside the bed frame and plaid quilt covers chests!
        const cuddleX = p.bedSide === 'left' ? -3.32 : -2.78;
        rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, cuddleX, 7, dt);
        rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, -1.48, 7, dt);
        rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, 0.65, 7, dt);
        rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, -Math.PI * 0.44, 7, dt);
        rig.bodyPivot.rotation.z = THREE.MathUtils.damp(
          rig.bodyPivot.rotation.z,
          p.bedSide === 'left' ? -0.1 : 0.1,
          7,
          dt,
        );
        // Gentle cuddle breathing sway with heads tilted warmly toward each other
        rig.headGroup.rotation.z = Math.sin(this.elapsed * 1.4) * 0.04 + (p.bedSide === 'left' ? -0.18 : 0.18);
        rig.leftArm.rotation.x = 0.25;
        rig.rightArm.rotation.x = 0.25;
        rig.leftArm.rotation.z = p.bedSide === 'left' ? -0.35 : 0.12;
        rig.rightArm.rotation.z = p.bedSide === 'right' ? 0.35 : -0.12;
        rig.leftLeg.rotation.x = 0;
        rig.rightLeg.rotation.x = 0;
        rig.nameSprite.position.y = 1.42;
      } else if (p.pose === 'sitting') {
        // Seated cozily on EITHER the living room sofa (x < 5) OR the balcony couch (x >= 5)!
        const isBalconyCouch = p.x >= 5.0;
        const targetX = isBalconyCouch ? 7.04 : p.slot === 0 ? 0.66 : 1.34;
        const targetZ = isBalconyCouch ? (p.slot === 0 ? -0.11 : 0.55) : -2.35;
        const targetY = isBalconyCouch ? -0.09 : -0.01;
        rig.root.position.x = THREE.MathUtils.damp(rig.root.position.x, targetX, 7, dt);
        rig.root.position.z = THREE.MathUtils.damp(rig.root.position.z, targetZ, 7, dt);
        rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, targetY, 7, dt);
        rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, -0.09, 7, dt);
        rig.bodyPivot.rotation.z = THREE.MathUtils.damp(rig.bodyPivot.rotation.z, p.slot === 0 ? 0.08 : -0.08, 7, dt);
        rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, -Math.PI * 0.46, 8, dt);
        rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -Math.PI * 0.46, 8, dt);

        // Animate arms & head affectionately during Coffee / Cake / Pasta feeding!
        const tr = this.activeTreat;
        let lArmX = -0.58;
        let rArmX = -0.58;
        let lArmZ = p.slot === 0 ? -0.14 : 0.05;
        let rArmZ = p.slot === 1 ? 0.14 : -0.05;
        let headZ = Math.sin(this.elapsed * 1.1 + p.slot) * 0.03 + (p.slot === 0 ? 0.12 : -0.12);
        let headX = 0;

        if (tr) {
          const isGiver = id === tr.giverId;
          const isReceiver = id === tr.receiverId;
          const t = tr.time;
          if (tr.treat === 'coffee') {
            const sip = t < 1.8 ? THREE.MathUtils.clamp((t - 0.5) / 1.1, 0, 1) : t < 3.1 ? 1 : THREE.MathUtils.clamp(1 - (t - 3.1) / 1.0, 0, 1);
            rArmX = THREE.MathUtils.lerp(-0.62, -1.52, sip);
            lArmX = -0.58;
            headX = -sip * 0.12;
          } else if (tr.feedMode && isGiver) {
            // Boy holds plate/bowl in left hand and feeds 1 bite to girl with right hand, then eats himself!
            lArmX = -1.05;
            if (t >= 0.7 && t < 2.9) {
              // Reach right arm toward girl
              const reach = t < 1.8 ? THREE.MathUtils.clamp((t - 0.7) / 1.1, 0, 1) : THREE.MathUtils.clamp(1 - (t - 2.4) / 0.5, 0, 1);
              rArmX = THREE.MathUtils.lerp(-0.95, -1.42, reach);
              rArmZ = (p.slot === 0 ? -0.58 : 0.58) * reach;
              headZ = p.slot === 0 ? -0.12 : 0.12;
            } else if (t >= 3.8 && t < 6.0) {
              // Bring fork up to his own mouth!
              const selfLift = t < 4.7 ? THREE.MathUtils.clamp((t - 3.8) / 0.9, 0, 1) : THREE.MathUtils.clamp(1 - (t - 5.3) / 0.7, 0, 1);
              rArmX = THREE.MathUtils.lerp(-0.95, -1.58, selfLift);
              rArmZ = 0.08 * selfLift;
              headX = -selfLift * 0.1;
            } else {
              rArmX = -0.95;
            }
          } else if (tr.feedMode && isReceiver) {
            // Girl leans happily toward the boy's bite!
            const lean = t >= 1.2 && t < 2.8 ? Math.sin(Math.min(1, (t - 1.2) / 1.6) * Math.PI) : 0;
            headX = lean * 0.1;
            headZ = (p.slot === 0 ? -0.16 : 0.16) * (0.4 + 0.6 * lean);
            lArmX = -0.48 - lean * 0.18;
            rArmX = -0.48 - lean * 0.18;
          } else if (!tr.feedMode && isGiver) {
            lArmX = -1.02;
            const eatLift = t < 2.2 ? THREE.MathUtils.clamp((t - 0.6) / 1.1, 0, 1) : THREE.MathUtils.clamp(1 - (t - 2.6) / 0.9, 0, 1);
            rArmX = THREE.MathUtils.lerp(-0.9, -1.56, eatLift);
            headX = -eatLift * 0.1;
          }
        }

        rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, lArmX, 8, dt);
        rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, rArmX, 8, dt);
        rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, lArmZ, 8, dt);
        rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, rArmZ, 8, dt);
        rig.headGroup.rotation.z = THREE.MathUtils.damp(rig.headGroup.rotation.z, headZ, 7, dt);
        rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, headX, 7, dt);
        rig.nameSprite.position.y = 1.66;
      } else {
        rig.root.position.y = THREE.MathUtils.damp(rig.root.position.y, 0, 8, dt);
        rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0, 8, dt);
        rig.bodyPivot.rotation.z = THREE.MathUtils.damp(rig.bodyPivot.rotation.z, 0, 8, dt);
        rig.nameSprite.position.y = 1.88;

        if (p.pose === 'walking') {
          const swing = Math.sin(this.elapsed * 10.5) * 0.52;
          rig.leftLeg.rotation.x = swing;
          rig.rightLeg.rotation.x = -swing;
          rig.leftArm.rotation.x = -swing * 0.7;
          rig.rightArm.rotation.x = swing * 0.7;
          rig.leftArm.rotation.z = 0;
          rig.rightArm.rotation.z = 0;
          rig.headGroup.rotation.z = 0;
        } else if (kissT > 0) {
          // Tender romantic kiss — both face each other, lean gently in with opposite slight head tilts!
          const prog = Math.min(1, (2.8 - kissT) / 2.8);
          const lean = Math.sin(prog * Math.PI);
          rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0.14 * lean, 10, dt);
          rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, 0.08 * lean, 10, dt);
          rig.headGroup.rotation.z = THREE.MathUtils.damp(
            rig.headGroup.rotation.z,
            (p.slot === 0 ? 0.14 : -0.14) * lean,
            10,
            dt,
          );
          rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.78 * lean, 10, dt);
          rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.78 * lean, 10, dt);
          rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, 0.24 * lean, 10, dt);
          rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, -0.24 * lean, 10, dt);
          rig.leftLeg.rotation.x = 0;
          rig.rightLeg.rotation.x = 0;
        } else if (hugT > 0) {
          // Warm cozy embrace — facing each other, arms wrapped wide, gentle sway side to side!
          const prog = Math.min(1, (3.2 - hugT) / 3.2);
          const hold = Math.sin(prog * Math.PI);
          const sway = Math.sin(this.elapsed * 2.6) * 0.055 * hold;
          rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0.16 * hold, 10, dt);
          rig.bodyPivot.rotation.z = THREE.MathUtils.damp(rig.bodyPivot.rotation.z, sway, 8, dt);
          rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, 0.06 * hold, 10, dt);
          rig.headGroup.rotation.z = THREE.MathUtils.damp(
            rig.headGroup.rotation.z,
            (p.slot === 0 ? 0.22 : -0.22) * hold,
            10,
            dt,
          );
          rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -1.25 * hold, 10, dt);
          rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -1.25 * hold, 10, dt);
          rig.leftArm.rotation.z = THREE.MathUtils.damp(rig.leftArm.rotation.z, 0.42 * hold, 10, dt);
          rig.rightArm.rotation.z = THREE.MathUtils.damp(rig.rightArm.rotation.z, -0.42 * hold, 10, dt);
          rig.leftLeg.rotation.x = 0;
          rig.rightLeg.rotation.x = 0;
        } else if (patT > 0) {
          // Reaching gentle patting gesture facing directly toward partner!
          const patWave = Math.sin(this.elapsed * 12) * 0.25;
          rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, 0.08, 8, dt);
          rig.rightArm.rotation.x = -1.72 + patWave;
          rig.rightArm.rotation.z = -0.18;
          rig.leftArm.rotation.x = -0.2;
          rig.headGroup.rotation.z = Math.sin(this.elapsed * 3.5) * 0.04;
          rig.leftLeg.rotation.x = 0;
          rig.rightLeg.rotation.x = 0;
        } else if (recvPatT > 0) {
          // Receiving pat — smiling directly back at partner with soft pleased nod!
          rig.leftLeg.rotation.x = 0;
          rig.rightLeg.rotation.x = 0;
          rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.12, 8, dt);
          rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.12, 8, dt);
          rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, 0.07, 8, dt);
          rig.headGroup.rotation.z = Math.sin(this.elapsed * 10) * 0.1;
        } else if (petT > 0) {
          rig.bodyPivot.rotation.x = 0.28;
          rig.rightArm.rotation.x = -1.1 + Math.sin(this.elapsed * 10) * 0.22;
        } else {
          // Gentle cozy breathing idle
          rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 8, dt);
          rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 8, dt);
          rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, Math.sin(this.elapsed * 1.8) * 0.04, 8, dt);
          rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -Math.sin(this.elapsed * 1.8) * 0.04, 8, dt);
          rig.leftArm.rotation.z = 0;
          rig.rightArm.rotation.z = 0;
          rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, 0, 8, dt);
          rig.headGroup.rotation.z = Math.sin(this.elapsed * 1.1) * 0.03;
        }
      }
    }

    // Softly slide plaid quilt forward below chin/neck so heads rest cleanly on pillows!
    this.cuddleCount = cuddlingPartners;
    const quiltTargetY = cuddlingPartners > 0 ? 0.77 : 0.56;
    const quiltTargetZ = cuddlingPartners > 0 ? 0.56 : 0.42;
    this.quiltMesh.position.y = THREE.MathUtils.damp(this.quiltMesh.position.y, quiltTargetY, 5, dt);
    this.quiltMesh.position.z = THREE.MathUtils.damp(this.quiltMesh.position.z, quiltTargetZ, 5, dt);
    if (this.cuddleCount >= 2 && this.elapsed - this.lastHeartTime > 1.35) {
      this.lastHeartTime = this.elapsed;
      this.spawnHearts(-3.05, 1.32, -2.55, 2);
    }

    // 5. Animate & autonomously roam Cats around the living room!
    for (const [id, rig] of this.catRigs.entries()) {
      const happy = rig.happyTimer > 0;
      if (happy) rig.happyTimer = Math.max(0, rig.happyTimer - dt);

      const roam = this.catRoam.get(id);
      let isWalking = false;
      if (!happy && roam) {
        if (roam.pauseTimer > 0) {
          roam.pauseTimer -= dt;
          if (roam.pauseTimer <= 0) {
            roam.waypointIdx = (roam.waypointIdx + 1) % roam.waypoints.length;
            const wp = roam.waypoints[roam.waypointIdx];
            roam.targetX = wp.x;
            roam.targetZ = wp.z;
            roam.walking = true;
          }
        } else if (roam.walking) {
          const dx = roam.targetX - rig.group.position.x;
          const dz = roam.targetZ - rig.group.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.12) {
            roam.walking = false;
            roam.pauseTimer = 3.2 + (id === 'mochi' ? 1.4 : 2.1);
          } else {
            isWalking = true;
            const speed = id === 'mochi' ? 0.62 : 0.72;
            const step = Math.min(dist, speed * dt);
            rig.group.position.x += (dx / dist) * step;
            rig.group.position.z += (dz / dist) * step;
            const desiredRot = Math.atan2(dx, dz);
            let deltaRot = desiredRot - rig.group.rotation.y;
            while (deltaRot > Math.PI) deltaRot -= Math.PI * 2;
            while (deltaRot < -Math.PI) deltaRot += Math.PI * 2;
            rig.group.rotation.y += deltaRot * Math.min(1, dt * 6);
          }
        }
      }

      // Articulated paw walk cycle
      if (isWalking) {
        const stride = Math.sin(this.elapsed * 9.5 + (id === 'mochi' ? 0 : 1.5)) * 0.45;
        rig.legs[0].rotation.x = stride;
        rig.legs[1].rotation.x = -stride;
        rig.legs[2].rotation.x = -stride;
        rig.legs[3].rotation.x = stride;
      } else {
        for (const lg of rig.legs) lg.rotation.x = THREE.MathUtils.damp(lg.rotation.x, 0, 8, dt);
      }

      const wagSpeed = happy ? 11.5 : isWalking ? 5.2 : 2.2;
      const wagAmp = happy ? 0.52 : 0.22;
      rig.tailPivot.rotation.y = Math.sin(this.elapsed * wagSpeed) * wagAmp;
      rig.headGroup.rotation.z = happy
        ? Math.sin(this.elapsed * 8.5) * 0.14
        : isWalking
          ? Math.sin(this.elapsed * 4.5) * 0.04
          : Math.sin(this.elapsed * 1.1) * 0.05;
      rig.group.position.y = happy
        ? Math.abs(Math.sin(this.elapsed * 9.0)) * 0.06
        : isWalking
          ? Math.abs(Math.sin(this.elapsed * 9.5)) * 0.015
          : 0;

      rig.eyeMeshes.forEach((em) => {
        em.visible = !happy;
      });
      rig.happyEyes.forEach((he) => {
        he.visible = happy;
      });
    }

    // 6. Animate Falling Snow outside balcony
    this.snowMesh.visible = this.snowing;
    if (this.snowing) {
      for (let i = 0; i < this.snowFlakes.length; i++) {
        const f = this.snowFlakes[i];
        f.y -= f.speed * dt;
        if (f.y < -1.5) f.y = 9.5 + Math.random() * 2;
        const fx = f.x + Math.sin(this.elapsed * 0.9 + f.phase) * f.drift;
        const fz = f.z + Math.cos(this.elapsed * 0.7 + f.phase) * f.drift;
        _tmpPos.set(fx, f.y, fz);
        _tmpQuat.identity();
        _tmpScale.setScalar(f.scale);
        _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
        this.snowMesh.setMatrixAt(i, _tmpMat);
      }
      this.snowMesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Animate floating Heart particles
    for (const h of this.hearts) {
      if (!h.active) continue;
      h.age += dt;
      if (h.age >= h.maxAge) {
        h.active = false;
        h.sprite.visible = false;
        continue;
      }
      h.sprite.position.x += h.vx * dt;
      h.sprite.position.y += h.vy * dt;
      h.sprite.position.z += h.vz * dt;
      const p = h.age / h.maxAge;
      h.sprite.material.opacity = 1 - p * p;
    }

    // 7b. Hot Air Balloon floating motion, burner flicker, flower handoff & firework right beside her!
    const bFlicker = 0.85 + 0.25 * Math.sin(this.elapsed * 12.5);
    this.balloonFlameMesh.scale.set(0.92 + 0.1 * Math.cos(this.elapsed * 9), bFlicker, 0.92 + 0.1 * Math.sin(this.elapsed * 9));
    this.balloonLight.intensity = 4.6 * (0.9 + 0.14 * bFlicker);

    if (this.balloonActive) {
      this.balloonTime += dt;
      const rise = THREE.MathUtils.clamp(this.balloonTime / 3.5, 0, 1);
      const targetY = THREE.MathUtils.lerp(5.4, 7.25, 1 - Math.pow(1 - rise, 2));
      this.balloonGroup.position.x = 14.2 + Math.sin(this.elapsed * 0.55) * 0.14;
      this.balloonGroup.position.y = targetY + Math.sin(this.elapsed * 0.95) * 0.2;
      this.balloonGroup.position.z = -1.6 + Math.cos(this.elapsed * 0.45) * 0.1;

      // Gently carry bouquet from giver (boy) to receiver (girl)
      if (!this.balloonReceiverId) {
        this.bouquetGroup.position.set(0, 1.0 + Math.sin(this.elapsed * 2) * 0.03, 0.25);
      } else if (this.balloonTime < 2.0) {
        this.bouquetGroup.position.set(-0.28, 0.96, 0.14);
      } else if (this.balloonTime < 4.2) {
        const u = (this.balloonTime - 2.0) / 2.2;
        const ease = u * u * (3 - 2 * u);
        this.bouquetGroup.position.set(
          THREE.MathUtils.lerp(-0.28, 0.18, ease),
          THREE.MathUtils.lerp(0.96, 1.06, ease),
          0.18,
        );
      } else {
        const u = THREE.MathUtils.clamp((this.balloonTime - 4.2) / 1.1, 0, 1);
        this.bouquetGroup.position.set(
          THREE.MathUtils.lerp(0.18, 0.34, u),
          THREE.MathUtils.lerp(1.06, 0.98, u) + Math.sin(this.elapsed * 2.4) * 0.02,
          0.22,
        );
      }

      // Smoothly lift camera along with rising balloon while keeping manual zoom/orbit natural
      if (this.camGoalPos && this.camGoalTarget) {
        this.camGoalPos.y = this.balloonGroup.position.y + 1.5;
        this.camGoalTarget.y = this.balloonGroup.position.y + 1.4;
      }
      this.controls.target.y = THREE.MathUtils.damp(
        this.controls.target.y,
        this.balloonGroup.position.y + 1.4,
        3.5,
        dt,
      );

      // THE MOMENT the girl receives the flowers -> a heart firework explodes right BESIDE her!
      if (!this.balloonReceivedFired && this.balloonTime >= 4.2) {
        this.balloonReceivedFired = true;
        const bx = this.balloonGroup.position.x;
        const by = this.balloonGroup.position.y;
        const bz = this.balloonGroup.position.z;
        this.spawnHeartFirework(bx + 2.45, by + 1.75, bz - 0.55, '#ff8cb8', 0.14, 'xy');
        this.spawnHearts(bx + 0.56, by + 1.68, bz + 0.06, 8);
        this.callbacks.onFireworkBurst?.(0.18);
        const giver = this.balloonGiverId ? this.partnersData.get(this.balloonGiverId) : null;
        const receiver = this.balloonReceiverId ? this.partnersData.get(this.balloonReceiverId) : null;
        this.callbacks.onBalloonPhase?.('received', {
          giverName: giver?.name || 'Partner',
          receiverName: receiver?.name || 'Partner',
        });
      }
      if (!this.balloonFollowupA && this.balloonTime >= 5.1) {
        this.balloonFollowupA = true;
        this.spawnHeartFirework(
          this.balloonGroup.position.x + 2.95,
          this.balloonGroup.position.y + 2.35,
          this.balloonGroup.position.z - 1.1,
          '#c9a6ff',
          0.11,
          'xy',
        );
        this.callbacks.onFireworkBurst?.(0.08);
      }
      if (!this.balloonFollowupB && this.balloonTime >= 6.4) {
        this.balloonFollowupB = true;
        this.spawnHeartFirework(
          this.balloonGroup.position.x + 2.15,
          this.balloonGroup.position.y + 2.45,
          this.balloonGroup.position.z - 0.75,
          '#ffd978',
          0.12,
          'xy',
        );
        this.callbacks.onFireworkBurst?.(0.24);
      }
    } else {
      // Gently bob idle parked hot air balloon out in the moonlit winter sky
      this.balloonGroup.position.x = THREE.MathUtils.damp(this.balloonGroup.position.x, 16.5, 1.2, dt);
      this.balloonGroup.position.y = THREE.MathUtils.damp(
        this.balloonGroup.position.y,
        9.2 + Math.sin(this.elapsed * 0.6) * 0.45,
        1.2,
        dt,
      );
      this.balloonGroup.position.z = THREE.MathUtils.damp(this.balloonGroup.position.z, -14.5, 1.2, dt);
    }

    // 7c. Couch Treats (Coffee sipping / Cake & Pasta feeding 1 bite to girl then boy eats!)
    if (this.activeTreat) {
      const tr = this.activeTreat;
      tr.time += dt;
      const t = tr.time;

      const helperMouth = (p: PartnerState) => {
        const isBalcony = p.x >= 5.0;
        const baseY = isBalcony ? -0.09 : -0.01;
        const fx = Math.sin(p.rotY);
        const fz = Math.cos(p.rotY);
        return new THREE.Vector3(p.x + fx * 0.25, baseY + 1.19, p.z + fz * 0.25);
      };
      const helperLap = (p: PartnerState) => {
        const isBalcony = p.x >= 5.0;
        const baseY = isBalcony ? -0.09 : -0.01;
        const fx = Math.sin(p.rotY);
        const fz = Math.cos(p.rotY);
        return new THREE.Vector3(p.x + fx * 0.42, baseY + 0.86, p.z + fz * 0.42);
      };

      const giver = this.partnersData.get(tr.giverId);
      const receiver = tr.receiverId ? this.partnersData.get(tr.receiverId) : null;

      if (tr.treat === 'coffee') {
        const seated = Array.from(this.partnersData.values()).filter((p) => p.pose === 'sitting');
        const sip = t < 1.8 ? THREE.MathUtils.clamp((t - 0.5) / 1.1, 0, 1) : t < 3.1 ? 1 : THREE.MathUtils.clamp(1 - (t - 3.1) / 1.0, 0, 1);
        this.treatMugs.forEach((mug, i) => {
          const p = seated[i];
          if (!p) {
            mug.visible = false;
            return;
          }
          mug.visible = true;
          const lap = helperLap(p);
          const mouth = helperMouth(p);
          mug.position.lerpVectors(lap, mouth, sip);
          mug.rotation.y = p.rotY + Math.PI * 0.4;
          mug.rotation.x = sip * 0.28;
          // Gentle steam puffs
          this.treatMugSteams[i].forEach((st) => {
            const stT = (this.elapsed * 0.7 + st.offset) % 1;
            st.mesh.position.y = 0.068 + stT * 0.16;
            (st.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(stT * Math.PI) * 0.34;
          });
        });
        if (!tr.coffeeSipFired && t >= 2.2) {
          tr.coffeeSipFired = true;
          seated.forEach((p) => this.spawnHearts(p.x, 1.48, p.z, 3));
        }
      } else if (giver) {
        const plateObj = tr.treat === 'cake' ? this.cakePlateGroup : this.pastaBowlGroup;
        plateObj.visible = true;
        this.treatForkGroup.visible = true;
        const gLap = helperLap(giver);
        const gMouth = helperMouth(giver);
        plateObj.position.copy(gLap);
        plateObj.rotation.y = giver.rotY + 0.35;

        const plateTop = new THREE.Vector3(gLap.x, gLap.y + 0.095, gLap.z);
        const forkPos = new THREE.Vector3().copy(plateTop);
        let targetLook = plateTop;
        let showBite = true;

        if (tr.feedMode && receiver) {
          const rMouth = helperMouth(receiver);
          if (t < 0.75) {
            forkPos.copy(plateTop);
            targetLook = rMouth;
          } else if (t < 2.25) {
            const u = (t - 0.75) / 1.5;
            const ease = u * u * (3 - 2 * u);
            forkPos.lerpVectors(plateTop, rMouth, ease);
            targetLook = rMouth;
          } else if (t < 2.75) {
            forkPos.copy(rMouth);
            targetLook = rMouth;
            if (t >= 2.42) showBite = false;
            if (!tr.fedFired && t >= 2.42) {
              tr.fedFired = true;
              this.spawnHearts(receiver.x, 1.56, receiver.z, 6);
            }
          } else if (t < 3.85) {
            const u = (t - 2.75) / 1.1;
            const ease = u * u * (3 - 2 * u);
            forkPos.lerpVectors(rMouth, plateTop, ease);
            showBite = t >= 3.5;
            targetLook = plateTop;
          } else if (t < 4.95) {
            const u = (t - 3.85) / 1.1;
            const ease = u * u * (3 - 2 * u);
            forkPos.lerpVectors(plateTop, gMouth, ease);
            targetLook = gMouth;
          } else if (t < 5.5) {
            forkPos.copy(gMouth);
            targetLook = gMouth;
            if (t >= 5.15) showBite = false;
            if (!tr.boyAteFired && t >= 5.15) {
              tr.boyAteFired = true;
              this.spawnHearts(giver.x, 1.56, giver.z, 5);
              this.callbacks.onTreatPhase?.('boyEating', {
                treat: tr.treat,
                giverName: tr.giverName,
                receiverName: tr.receiverName,
              });
            }
          } else {
            const u = THREE.MathUtils.clamp((t - 5.5) / 1.0, 0, 1);
            forkPos.lerpVectors(gMouth, plateTop, u);
            showBite = false;
            targetLook = plateTop;
          }
        } else {
          // Solo cozy eating!
          if (t < 0.7) {
            forkPos.copy(plateTop);
          } else if (t < 2.0) {
            const u = (t - 0.7) / 1.3;
            forkPos.lerpVectors(plateTop, gMouth, u * u * (3 - 2 * u));
            targetLook = gMouth;
          } else if (t < 2.6) {
            forkPos.copy(gMouth);
            targetLook = gMouth;
            if (t >= 2.25) showBite = false;
            if (!tr.boyAteFired && t >= 2.25) {
              tr.boyAteFired = true;
              this.spawnHearts(giver.x, 1.56, giver.z, 4);
            }
          } else {
            const u = THREE.MathUtils.clamp((t - 2.6) / 1.0, 0, 1);
            forkPos.lerpVectors(gMouth, plateTop, u);
            showBite = false;
          }
        }

        this.treatForkGroup.position.copy(forkPos);
        this.treatForkGroup.lookAt(targetLook.x, targetLook.y + 0.02, targetLook.z);
        this.forkCakeBite.visible = showBite && tr.treat === 'cake';
        this.forkPastaBite.visible = showBite && tr.treat === 'pasta';
      }

      if (t >= tr.duration) {
        this.stopCouchTreat();
      }
    }

    // 8. Christmas Celebration choreography & Heart-Shaped Fireworks!
    if (this.celebrationActive) {
      this.celebrationTime += dt;
      while (
        this.nextBurstIdx < this.fireworkSchedule.length &&
        this.celebrationTime >= this.fireworkSchedule[this.nextBurstIdx].t
      ) {
        const spec = this.fireworkSchedule[this.nextBurstIdx];
        this.spawnHeartFirework(spec.x, spec.y, spec.z, spec.color, spec.scale);
        this.callbacks.onFireworkBurst?.(spec.pitch);
        this.nextBurstIdx++;
      }

      if (this.celebrationPhase === 'fireworks' && this.celebrationTime >= 10.6) {
        this.celebrationPhase = 'happyChristmas';
        this.callbacks.onCelebrationPhase?.('happyChristmas');
      } else if (this.celebrationPhase === 'happyChristmas' && this.celebrationTime >= 14.2) {
        this.celebrationPhase = 'iLoveYou';
        this.callbacks.onCelebrationPhase?.('iLoveYou');
      } else if (this.celebrationPhase === 'iLoveYou' && this.celebrationTime >= 20.5) {
        this.celebrationPhase = 'idle';
        this.celebrationActive = false;
        this.callbacks.onCelebrationPhase?.('done');
      }
    }

    this.fireworkLight.intensity = THREE.MathUtils.damp(this.fireworkLight.intensity, 0, 2.8, dt);

    for (const fw of this.fireworks) {
      if (!fw.active) continue;
      fw.age += dt;
      if (fw.age >= fw.maxAge) {
        fw.active = false;
        fw.sprite.visible = false;
        continue;
      }
      // Crisp radial expansion into a heart shape, gently decelerating + soft drift down
      const drag = Math.exp(-1.15 * dt);
      fw.vx *= drag;
      fw.vy = fw.vy * drag - 0.55 * dt;
      fw.vz *= drag;
      fw.sprite.position.x += fw.vx * dt;
      fw.sprite.position.y += fw.vy * dt;
      fw.sprite.position.z += fw.vz * dt;

      const p = fw.age / fw.maxAge;
      const twinkle = 0.72 + 0.28 * Math.sin(this.elapsed * 18 + fw.maxAge * 12);
      const fade = p < 0.12 ? p / 0.12 : Math.pow(1 - (p - 0.12) / 0.88, 1.4);
      fw.sprite.material.opacity = fade * twinkle;
      fw.sprite.scale.setScalar(fw.baseScale * (0.75 + 0.5 * Math.sin(Math.min(1, p * 2.2) * Math.PI * 0.5)));
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('wheel', this.onWheelBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material.dispose();
      }
    });

    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
