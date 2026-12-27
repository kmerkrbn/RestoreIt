import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  DIRT_TYPES,
  LIGHT_FINISHES,
  MAPS,
  MAX_TOOL_LEVEL,
  STAFF_CATALOG,
  TOOL_ORDER,
  TOOLS,
} from './catalog';
import { ProceduralAudio } from './audio';
import {
  createBeachCabana,
  createBollardLight,
  createDebrisMesh,
  createDivingTower,
  createFirstPersonToolRig,
  createFlowerPlanter,
  createLostItemMesh,
  createLoungeBar,
  createMediterraneanTree,
  createOutdoorShower,
  createPitchedMediterraneanRoof,
  createPlayerAvatar,
  createPoolLadder,
  createPoolRobot,
  createPumpStation,
  createRecyclingStation,
  createStartingBlock,
  createSunLounger,
  createUmbrella,
  createWashableCamperModel,
  createWashableCarModel,
  type FirstPersonRig,
  type PlayerAvatarRig,
} from './models';
import {
  applySurfaceCleanDelta,
  computeCleanPower,
  computeCleanStats,
  getUpgradeCost,
  isPlasticDebris,
  stepWaterSimulation,
} from './rules';
import {
  createGodRayMaterial,
  createRealisticWaterMaterial,
  createSkyDomeMaterial,
} from './shaders';
import {
  createCausticsTexture,
  createContactShadowTexture,
  createDeckTextures,
  createGrassTextures,
  createMasonryWallTextures,
  createNameSprite,
  createPoolTileTextures,
  createScoreboardTexture,
  createStuccoTextures,
  createTerracottaRoofTextures,
  createWindowInteriorTexture,
  createWoodTextures,
  renderDirtOverlayCanvas,
  renderDirtOverlayCell,
} from './textures';
import type {
  AtmosphereId,
  BasketState,
  ChemicalId,
  CleanStats,
  DirtType,
  GamePhase,
  HudSnapshot,
  MapId,
  PlayerAppearance,
  PlayerSave,
  RemotePlayer,
  RestorationState,
  RoomPoolSnapshot,
  ToolId,
  WeatherId,
} from './types';

// Reusable scratch math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

const MAX_PARTICLES = 240;
const WALL_TEX_W = 1280;
const WALL_TEX_H = 192;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface RippleSlot {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  active: boolean;
}

interface WashableAssetTarget {
  id: string;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  cleanColor: THREE.Color;
  grimeColor: THREE.Color;
  dirtType: DirtType;
  dirtRemaining: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snap: HudSnapshot) => void;
  onGainReward: (coins: number, gems: number, xp: number, cellsCleaned: number, debrisDelta: number) => void;
  onToolWear: (toolId: ToolId, wear: number) => void;
  onConsumeChem: (chemId: Exclude<ChemicalId, 'none'>, amount: number) => void;
  onCollectLostItem: (item: {
    id: string;
    kind: 'coin' | 'ring' | 'watch' | 'compass' | 'relic';
    name: string;
    rarity: 'Sıradan' | 'Nadir' | 'Epik';
    valueCoins: number;
    valueGems: number;
  }) => void;
  onNetworkSend: (payload: Record<string, unknown>) => void;
  onNetworkMove: (data: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    tool: ToolId;
    active: boolean;
    aimX: number;
    aimY: number;
    aimZ: number;
  }) => void;
  onRequestPause: () => void;
  onRequestStartFromTitle: () => void;
  onRequestQuickRepair?: (toolId: ToolId) => void;
  onRequestToggleChecklist?: () => void;
  onRequestToggleDock?: () => void;
  onRequestToggleHud?: () => void;
  onRequestTogglePumpPanel?: () => void;
  onRequestToggleRecyclePanel?: () => void;
  onRequestOpenTab?: (tab: 'shop' | 'contracts' | 'character') => void;
  onRecycleBonus?: (coins: number, xp: number, label: string) => void;
}

/** Attach uv1 attribute copy from uv so Three.js aoMap renders cleanly */
function attachAoUv(geo: THREE.BufferGeometry) {
  const uv = geo.attributes.uv;
  if (uv && !geo.attributes.uv1) {
    geo.setAttribute('uv1', uv.clone());
  }
}

export class RestoreItSceneEngine {
  private container: HTMLElement;
  private cb: EngineCallbacks;
  private audio: ProceduralAudio;
  private getSave: () => PlayerSave;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private maxAniso: number;
  private shadowTex: THREE.CanvasTexture;
  private causticsTex: THREE.CanvasTexture;

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private lastHudPush = 0;
  private lastMoveEmit = 0;
  private lastRobotStep = 0;
  private lastStaffStep = 0;
  private toastMsg: string | null = null;
  private toastTimer = 0;

  // Game state — defaults to FIRST-PERSON POV as requested!
  private phase: GamePhase = 'title';
  private pool: RoomPoolSnapshot;
  private roomId: string | null = null;
  private connected = false;
  private activeTool: ToolId = 'skimmer';
  private activeChemical: ChemicalId = 'algaecide';
  private cameraMode: 'third' | 'first' = 'first';
  private showcaseMode: 'none' | 'before' | 'after' = 'none';

  // Camera rig & FPS look state
  private camYaw = 0.0; // Facing -Z straight toward the neglected pool & villa
  private camPitch = -0.34; // Gently angled down toward pool surface & debris
  private camDist = 14.5;
  private camCurrentPos = new THREE.Vector3(0, 1.65, 9.5);
  private camCurrentLook = new THREE.Vector3(0, -0.5, 0);
  private cameraShake = 0;
  private pointerLocked = false;
  private ignoreNextLockedMove = false;
  private draggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownLeft = false;
  private pointerNdc = new THREE.Vector2(0, 0);
  private swayX = 0;
  private swayY = 0;
  private motionBlurAmount = 0;
  private aimDirtType: DirtType | null = null;
  private aimDirtAmount = 0;
  private aimOutOfRange = false;
  private aimTargetKind: 'debris_float' | 'debris_sunk' | 'lost' | 'pump' | null = null;

  // Input state
  private keys = new Set<string>();
  private raycaster = new THREE.Raycaster();

  // Lighting, Sky, Volumetric Fog, Weather
  private skyMat: THREE.ShaderMaterial;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private godRaysGroup = new THREE.Group();
  private godRayMat: THREE.ShaderMaterial;
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private dustPoints: THREE.Points | null = null;
  private ripples: RippleSlot[] = [];
  private underwaterLights: THREE.PointLight[] = [];
  private lightFixtures: THREE.MeshStandardMaterial[] = [];

  // World groups
  private worldGroup = new THREE.Group();
  private poolFloorMesh: THREE.Mesh | null = null;
  private poolFloorDirtMesh: THREE.Mesh | null = null;
  private causticsMesh: THREE.Mesh | null = null;
  private causticsMat: THREE.MeshBasicMaterial | null = null;
  private poolWallMeshes: THREE.Mesh[] = [];
  private poolWallDirtMeshes: THREE.Mesh[] = [];
  private deckMeshes: THREE.Mesh[] = [];
  private waterMesh: THREE.Mesh | null = null;
  private waterShaderMat: THREE.ShaderMaterial;
  private floorTileMat: THREE.MeshStandardMaterial | null = null;
  private deckMat: THREE.MeshStandardMaterial | null = null;
  private decorGroup = new THREE.Group();
  private fountainGroup = new THREE.Group();
  private debrisMeshes = new Map<string, THREE.Group>();
  private lostMeshes = new Map<string, THREE.Group>();
  private pumpRig: ReturnType<typeof createPumpStation> | null = null;
  private pumpWorldPos = new THREE.Vector3(-8, 0, -4);
  private pumpBeaconMesh: THREE.Group | null = null;
  private recycleWorldPos = new THREE.Vector3(10, 0, 4);
  private recycleBeaconMesh: THREE.Mesh | null = null;
  private atmosphere: AtmosphereId = 'day';
  private basket: BasketState = { plastic: 0, organic: 0, max: 25 };
  private activeStoryTitle: string | null = null;
  private storyTimeLeft: number | null = null;
  private stormSpawnTimer = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private staffRigs = new Map<string, { rig: PlayerAvatarRig; angle: number; speed: number }>();
  private spotLights: THREE.SpotLight[] = [];
  private robotMesh: THREE.Group | null = null;
  private robotDir = new THREE.Vector2(1, 0.7).normalize();

  // Dirt dynamic canvases
  private dirtTexW: number;
  private dirtTexH: number;
  private floorDirtCanvas = document.createElement('canvas');
  private floorDirtCtx: CanvasRenderingContext2D;
  private floorDirtTex: THREE.CanvasTexture;
  private wallDirtCanvas = document.createElement('canvas');
  private wallDirtCtx: CanvasRenderingContext2D;
  private wallDirtTex: THREE.CanvasTexture;
  private wallColsTotal = 124;
  private floorDirtyFlag = false;
  private wallDirtyFlag = false;

  // Player & remote players + First-person viewmodel rig
  private playerRig: PlayerAvatarRig;
  private fpRig: FirstPersonRig;
  private playerPos = new THREE.Vector3(0, 0, 9.2);
  private playerYaw = Math.PI;
  private remoteRigs = new Map<string, { rig: PlayerAvatarRig; tag: THREE.Sprite; data: RemotePlayer }>();

  // Tool stream beam & cursor ring
  private streamBeam: THREE.Mesh;
  private cursorRing: THREE.Mesh;
  private lastAimWorld = new THREE.Vector3();
  private hasValidAim = false;

  // Pooled particles
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Interactable raycast targets
  private cleanTargets: THREE.Object3D[] = [];
  private washableAssets = new Map<string, WashableAssetTarget>();
  private nextWashableAssetId = 1;
  private rewardCoinAccum = 0;
  private rewardXpAccum = 0;
  private rewardCellsAccum = 0;
  private pendingFloorCells = new Map<number, { idx: number; val: number; foam?: number }>();
  private pendingWallCells = new Map<number, { idx: number; val: number }>();
  private lastDeltaEmit = 0;

  // Listeners bound references
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onContextLostBound: (e: Event) => void;
  private onPointerLockChangeBound: () => void;

  constructor(
    container: HTMLElement,
    initialPool: RoomPoolSnapshot,
    audio: ProceduralAudio,
    getSave: () => PlayerSave,
    cb: EngineCallbacks,
  ) {
    this.container = container;
    this.pool = initialPool;
    this.audio = audio;
    this.getSave = getSave;
    this.cb = cb;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.dirtTexW = this.isSoftwareGl ? 512 : 768;
    this.dirtTexH = this.isSoftwareGl ? 512 : 768;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const rect = container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(240, rect.height || window.innerHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'crosshair';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // Balanced atmospheric depth fog (natural crisp sky blue, never washed out)
    this.scene.fog = new THREE.FogExp2(0x9bc0e3, 0.0038);

    this.camera = new THREE.PerspectiveCamera(64, w / h, 0.08, 280);
    this.scene.add(this.camera);

    // Atmospheric Sky Dome with Rayleigh gradient, soft sun halo & animated fBM clouds
    this.skyMat = createSkyDomeMaterial();
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(195, 28, 18), this.skyMat);
    this.scene.add(skyDome);

    // Realistic SSR-style Fresnel pool water shader
    this.waterShaderMat = createRealisticWaterMaterial();

    // Subtle Emissive Bloom ONLY on emissive lights/bulbs (never blows out walls)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.45, 0.95);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    // Balanced PMREM reflections for gleaming chrome, tiles & wet tools without washing out stucco
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;

    // Natural sunlit Mediterranean afternoon lighting rig with crisp shadow contrast
    this.hemiLight = new THREE.HemisphereLight(0x9bc8f5, 0x6b5d47, 0.85);
    this.hemiLight.position.set(0, 48, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d6, 2.05);
    this.sunLight.position.set(26, 26, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const sd = 38;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x7aaae0, 0.42);
    rimLight.position.set(-22, 14, -22);
    this.scene.add(rimLight);

    // Subtle volumetric sunbeam god-ray shafts slanting down onto the pool
    this.godRayMat = createGodRayMaterial();
    const rayCoords: Array<[number, number, number]> = [
      [-4.5, 5.2, -2.5],
      [1.8, 5.6, 1.2],
      [5.5, 5.0, -3.5],
    ];
    for (const [rx, ry, rz] of rayCoords) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 3.6, 15, 14, 1, true), this.godRayMat);
      cone.position.set(rx, ry, rz);
      cone.rotation.z = 0.42;
      cone.rotation.x = 0.24;
      this.godRaysGroup.add(cone);
    }
    this.scene.add(this.godRaysGroup);

    this.shadowTex = createContactShadowTexture();
    this.causticsTex = createCausticsTexture();

    // Dirt overlay canvases
    this.floorDirtCanvas.width = this.dirtTexW;
    this.floorDirtCanvas.height = this.dirtTexH;
    this.floorDirtCtx = this.floorDirtCanvas.getContext('2d')!;
    this.floorDirtTex = new THREE.CanvasTexture(this.floorDirtCanvas);
    this.floorDirtTex.colorSpace = THREE.SRGBColorSpace;
    this.floorDirtTex.anisotropy = this.maxAniso;

    this.wallDirtCanvas.width = WALL_TEX_W;
    this.wallDirtCanvas.height = WALL_TEX_H;
    this.wallDirtCtx = this.wallDirtCanvas.getContext('2d')!;
    this.wallDirtTex = new THREE.CanvasTexture(this.wallDirtCanvas);
    this.wallDirtTex.colorSpace = THREE.SRGBColorSpace;
    this.wallDirtTex.anisotropy = this.maxAniso;

    // World root
    this.scene.add(this.worldGroup);
    this.scene.add(this.decorGroup);
    this.scene.add(this.fountainGroup);

    // Local Player 3rd-person avatar (shown only when toggled to V = 3rd-person)
    const initApp = this.getSave().appearance;
    this.playerRig = createPlayerAvatar(initApp?.shirtColor ?? '#0ea5e9', this.shadowTex, initApp);
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.visible = false;
    this.scene.add(this.playerRig.root);

    // First-person POV technician hands + upgradeable tool viewmodel attached directly to camera!
    this.fpRig = createFirstPersonToolRig();
    if (initApp) this.fpRig.setAppearance(initApp);
    this.fpRig.setTool(this.activeTool, this.getSave().tools[this.activeTool]?.level ?? 1);
    this.fpRig.root.visible = false;
    this.camera.add(this.fpRig.root);

    // Tool stream beam
    this.streamBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.14, 1, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.streamBeam.visible = false;
    this.scene.add(this.streamBeam);

    // Cursor target ring
    this.cursorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.56, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.cursorRing.rotation.x = -Math.PI / 2;
    this.cursorRing.visible = false;
    this.scene.add(this.cursorRing);

    // Pooled instanced particle system
    const pGeo = new THREE.SphereGeometry(0.085, 6, 5);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeTranslation(0, -100, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    this.createAtmosphereParticles();
    this.rebuildWorld(this.pool);
    this.applyWeather(this.pool.weather);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onResizeBound = () => this.handleResize();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.keys.delete(e.code);
    this.onBlurBound = () => {
      this.keys.clear();
      this.pointerDownLeft = false;
      this.draggingOrbit = false;
    };
    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onContextLostBound = (e) => e.preventDefault();
    this.onPointerLockChangeBound = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      if (this.pointerLocked) {
        this.pointerNdc.set(0, 0);
        // Some browsers report the cursor's pre-lock screen displacement as the first
        // relative move. Ignore it so the first click never whips the camera away.
        this.ignoreNextLockedMove = true;
      } else {
        this.ignoreNextLockedMove = false;
      }
      this.pushHud(true);
    };

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onBlurBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    dom.addEventListener('wheel', this.onWheelBound, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenuBound);
    dom.addEventListener('webglcontextlost', this.onContextLostBound);

    this.pushHud(true);
    this.tick();
  }

  private createAtmosphereParticles() {
    // 1. Slanted volumetric rain streaks
    const rainCount = this.isSoftwareGl ? 320 : 900;
    const arr = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const x = (Math.random() - 0.5) * 44;
      const y = Math.random() * 20;
      const z = (Math.random() - 0.5) * 44;
      arr[i * 6 + 0] = x;
      arr[i * 6 + 1] = y;
      arr[i * 6 + 2] = z;
      arr[i * 6 + 3] = x + 0.16;
      arr[i * 6 + 4] = y - 1.35;
      arr[i * 6 + 5] = z;
    }
    this.rainPositions = arr;
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const rMat = new THREE.LineBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.52 });
    this.rainLines = new THREE.LineSegments(rGeo, rMat);
    this.rainLines.visible = this.pool.weather === 'rainy';
    this.scene.add(this.rainLines);

    // 2. Floating sunlit pollen / dust motes in sunny weather
    const dustCount = this.isSoftwareGl ? 40 : 120;
    const dArr = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dArr[i * 3 + 0] = (Math.random() - 0.5) * 28;
      dArr[i * 3 + 1] = 0.6 + Math.random() * 7;
      dArr[i * 3 + 2] = (Math.random() - 0.5) * 32;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dArr, 3));
    const dMat = new THREE.PointsMaterial({
      color: 0xfff7d6,
      size: 0.08,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(dGeo, dMat);
    this.scene.add(this.dustPoints);

    // 3. Pooled expanding rain splash ripple rings on pool surface
    const ripGeo = new THREE.RingGeometry(0.16, 0.22, 18);
    ripGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(
        ripGeo,
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, depthWrite: false }),
      );
      m.visible = false;
      this.scene.add(m);
      this.ripples.push({ mesh: m, age: 0, maxAge: 0.7, active: false });
    }
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  public rebuildWorld(snapshot: RoomPoolSnapshot) {
    this.pool = snapshot;
    const map = MAPS[snapshot.mapId];
    this.wallColsTotal = (map.gridW + map.gridH) * 2;
    this.clearGroup(this.worldGroup);
    this.clearGroup(this.decorGroup);
    this.clearGroup(this.fountainGroup);
    this.cleanTargets = [];
    this.washableAssets.clear();
    this.nextWashableAssetId = 1;
    this.poolWallMeshes = [];
    this.poolWallDirtMeshes = [];
    this.deckMeshes = [];
    this.underwaterLights = [];
    this.lightFixtures = [];
    this.debrisMeshes.clear();
    this.lostMeshes.clear();

    const halfW = map.width / 2;
    const halfL = map.length / 2;
    const depth = map.depth;

    // 1. Procedural fBM grass lawn with Normal + Roughness maps
    const grassSet = createGrassTextures(this.maxAniso);
    const groundMat = new THREE.MeshStandardMaterial({
      map: grassSet.map,
      normalMap: grassSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: grassSet.roughnessMap,
      roughness: 0.96,
      color: 0xffffff,
    });
    const borderN = 10.5;
    const deckW = map.width + borderN * 2;
    const deckL = map.length + borderN * 2;
    const lawnSpan = 260;
    const lawnPieces = [
      { w: lawnSpan, l: (lawnSpan - deckL) / 2, x: 0, z: -(deckL + (lawnSpan - deckL) / 2) / 2 },
      { w: lawnSpan, l: (lawnSpan - deckL) / 2, x: 0, z: (deckL + (lawnSpan - deckL) / 2) / 2 },
      { w: (lawnSpan - deckW) / 2, l: deckL, x: -(deckW + (lawnSpan - deckW) / 2) / 2, z: 0 },
      { w: (lawnSpan - deckW) / 2, l: deckL, x: (deckW + (lawnSpan - deckW) / 2) / 2, z: 0 },
    ];
    for (const lp of lawnPieces) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(lp.w, lp.l), groundMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(lp.x, -0.05, lp.z);
      m.receiveShadow = true;
      this.worldGroup.add(m);
    }

    // Distant rolling Mediterranean hills with richer natural olive-pine tone
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x354a2b, roughness: 0.96 });
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const dist = 82 + (i % 3) * 16;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(18 + (i % 4) * 6, 14, 10), hillMat);
      hill.scale.set(1.75, 0.42, 1.35);
      hill.position.set(Math.cos(a) * dist, -2.5, Math.sin(a) * dist);
      this.worldGroup.add(hill);
    }

    // 2. Expansive Pool Decking with full PBR (Albedo + Normal + Roughness + AO)
    const deckSet = createDeckTextures(snapshot.restoration.deck, this.maxAniso, 6, 6);
    this.deckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: deckSet.map,
      normalMap: deckSet.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: deckSet.roughnessMap,
      aoMap: deckSet.aoMap,
      aoMapIntensity: 0.72,
      roughness: 0.88,
    });
    const deckParts = [
      { w: map.width + borderN * 2, l: borderN, x: 0, z: -(halfL + borderN / 2) },
      { w: map.width + borderN * 2, l: borderN, x: 0, z: halfL + borderN / 2 },
      { w: borderN, l: map.length, x: -(halfW + borderN / 2), z: 0 },
      { w: borderN, l: map.length, x: halfW + borderN / 2, z: 0 },
    ];
    for (const dp of deckParts) {
      const dGeo = new THREE.BoxGeometry(dp.w, 0.24, dp.l);
      attachAoUv(dGeo);
      const m = new THREE.Mesh(dGeo, this.deckMat);
      m.position.set(dp.x, -0.12, dp.z);
      m.receiveShadow = true;
      this.worldGroup.add(m);
      this.deckMeshes.push(m);
    }

    // Raised coping rim lip around the pool edge (toned natural limestone)
    const copingMat = new THREE.MeshStandardMaterial({ color: 0xb5a68e, roughness: 0.65, metalness: 0.04 });
    const cH = 0.095;
    const cW = 0.42;
    const copings = [
      { w: map.width + cW * 2, l: cW, x: 0, z: -(halfL + cW / 2) },
      { w: map.width + cW * 2, l: cW, x: 0, z: halfL + cW / 2 },
      { w: cW, l: map.length, x: -(halfW + cW / 2), z: 0 },
      { w: cW, l: map.length, x: halfW + cW / 2, z: 0 },
    ];
    for (const cp of copings) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(cp.w, cH, cp.l), copingMat);
      m.position.set(cp.x, cH / 2, cp.z);
      m.receiveShadow = true;
      m.castShadow = true;
      this.worldGroup.add(m);
    }

    // 3. Pool Floor with full PBR ceramic mosaic tiles (Albedo + Normal + Roughness + AO)
    const tileSet = createPoolTileTextures(
      snapshot.restoration.tile,
      this.maxAniso,
      Math.round(map.width / 2),
      Math.round(map.length / 2),
    );
    this.floorTileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tileSet.map,
      normalMap: tileSet.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: tileSet.roughnessMap,
      aoMap: tileSet.aoMap,
      aoMapIntensity: 0.72,
      roughness: 0.55,
      metalness: 0.08,
    });

    const floorGeo = new THREE.PlaneGeometry(map.width, map.length);
    attachAoUv(floorGeo);
    this.poolFloorMesh = new THREE.Mesh(floorGeo, this.floorTileMat);
    this.poolFloorMesh.rotation.x = -Math.PI / 2;
    this.poolFloorMesh.position.y = -depth;
    this.poolFloorMesh.receiveShadow = true;
    this.poolFloorMesh.userData = { surface: 'floor' };
    this.worldGroup.add(this.poolFloorMesh);

    // Shimmering animated underwater caustic projection above clean tiles!
    this.causticsMat = new THREE.MeshBasicMaterial({
      map: this.causticsTex,
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.causticsMesh = new THREE.Mesh(new THREE.PlaneGeometry(map.width - 0.1, map.length - 0.1), this.causticsMat);
    this.causticsMesh.rotation.x = -Math.PI / 2;
    this.causticsMesh.position.y = -depth + 0.014;
    this.causticsMesh.renderOrder = 2;
    this.worldGroup.add(this.causticsMesh);

    // Dynamic fBM-eroded organic dirt overlay above tiles
    const floorDirtMat = new THREE.MeshStandardMaterial({
      map: this.floorDirtTex,
      transparent: true,
      roughness: 0.88,
      metalness: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.poolFloorDirtMesh = new THREE.Mesh(new THREE.PlaneGeometry(map.width, map.length), floorDirtMat);
    this.poolFloorDirtMesh.rotation.x = -Math.PI / 2;
    this.poolFloorDirtMesh.position.y = -depth + 0.025;
    this.poolFloorDirtMesh.userData = { surface: 'floor' };
    this.worldGroup.add(this.poolFloorDirtMesh);
    this.cleanTargets.push(this.poolFloorDirtMesh);

    if (snapshot.mapId === 'olympic') {
      const laneMat = new THREE.MeshBasicMaterial({ color: 0x0f2a44, transparent: true, opacity: 0.72 });
      for (let i = -2; i <= 2; i++) {
        const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.24, map.length - 2.4), laneMat);
        lane.rotation.x = -Math.PI / 2;
        lane.position.set(i * 3, -depth + 0.018, 0);
        this.worldGroup.add(lane);
      }
    }

    // 4. Four Interior Pool Walls with PBR tiles + vertical drip dirt atlas
    const wallsSpec: Array<{
      name: 'north' | 'south' | 'west' | 'east';
      w: number;
      x: number;
      z: number;
      ry: number;
      uStart: number;
      uLen: number;
      inX: number;
      inZ: number;
    }> = [
      { name: 'north', w: map.width, x: 0, z: -halfL, ry: 0, uStart: 0, uLen: map.gridW, inX: 0, inZ: 0.025 },
      { name: 'south', w: map.width, x: 0, z: halfL, ry: Math.PI, uStart: map.gridW, uLen: map.gridW, inX: 0, inZ: -0.025 },
      { name: 'west', w: map.length, x: -halfW, z: 0, ry: Math.PI / 2, uStart: map.gridW * 2, uLen: map.gridH, inX: 0.025, inZ: 0 },
      { name: 'east', w: map.length, x: halfW, z: 0, ry: -Math.PI / 2, uStart: map.gridW * 2 + map.gridH, uLen: map.gridH, inX: -0.025, inZ: 0 },
    ];

    for (const ws of wallsSpec) {
      const tileWallGeo = new THREE.PlaneGeometry(ws.w, depth);
      attachAoUv(tileWallGeo);
      const wallMesh = new THREE.Mesh(tileWallGeo, this.floorTileMat);
      wallMesh.position.set(ws.x, -depth / 2, ws.z);
      wallMesh.rotation.y = ws.ry;
      wallMesh.receiveShadow = true;
      this.worldGroup.add(wallMesh);
      this.poolWallMeshes.push(wallMesh);

      const dirtWallGeo = new THREE.PlaneGeometry(ws.w, depth);
      const uv = dirtWallGeo.attributes.uv;
      const u0 = ws.uStart / this.wallColsTotal;
      const u1 = (ws.uStart + ws.uLen) / this.wallColsTotal;
      for (let i = 0; i < uv.count; i++) {
        uv.setX(i, u0 + uv.getX(i) * (u1 - u0));
      }
      uv.needsUpdate = true;

      const wdMat = new THREE.MeshStandardMaterial({
        map: this.wallDirtTex,
        transparent: true,
        roughness: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const wdMesh = new THREE.Mesh(dirtWallGeo, wdMat);
      wdMesh.position.set(ws.x + ws.inX, -depth / 2, ws.z + ws.inZ);
      wdMesh.rotation.y = ws.ry;
      wdMesh.userData = { surface: 'wall', wall: ws.name, uStart: ws.uStart, uLen: ws.uLen };
      this.worldGroup.add(wdMesh);
      this.poolWallDirtMeshes.push(wdMesh);
      this.cleanTargets.push(wdMesh);
    }

    // 5. Recessed Underwater LED Light Fixtures (glow with emissive bloom!)
    const fixtureGeo = new THREE.BoxGeometry(0.12, 0.24, 0.72);
    const lightPreset = LIGHT_FINISHES.find((l) => l.id === snapshot.restoration.light) ?? LIGHT_FINISHES[0];
    [-1, 1].forEach((side) => {
      [-map.length * 0.26, map.length * 0.26].forEach((lz) => {
        const mat = new THREE.MeshStandardMaterial({
          color: lightPreset.id === 'off' ? 0x64748b : lightPreset.color,
          emissive: lightPreset.id === 'off' ? 0x000000 : lightPreset.color,
          emissiveIntensity: lightPreset.id === 'off' ? 0 : 2.1,
          roughness: 0.16,
        });
        this.lightFixtures.push(mat);
        const fix = new THREE.Mesh(fixtureGeo, mat);
        fix.position.set(side * (halfW - 0.04), -depth * 0.52, lz);
        this.worldGroup.add(fix);
      });
    });

    [-map.length * 0.22, map.length * 0.22].forEach((lz) => {
      const pl = new THREE.PointLight(lightPreset.color, lightPreset.id === 'off' ? 0 : 5.5, map.width * 1.45, 2);
      pl.position.set(0, -depth * 0.5, lz);
      this.worldGroup.add(pl);
      this.underwaterLights.push(pl);
    });

    // 6. Stainless pool ladder & shallow corner steps
    const ladder = createPoolLadder(depth);
    ladder.position.set(halfW - 0.12, 0, halfL - 2.1);
    ladder.rotation.y = Math.PI / 2;
    this.worldGroup.add(ladder);

    const stepMat = this.floorTileMat;
    for (let s = 0; s < 3; s++) {
      const stepGeo = new THREE.BoxGeometry(2.4 - s * 0.05, 0.36, 0.55);
      attachAoUv(stepGeo);
      const step = new THREE.Mesh(stepGeo, stepMat);
      step.position.set(-halfW + 1.5, -0.25 - s * 0.38, halfL - 0.32 - s * 0.52);
      step.receiveShadow = true;
      this.worldGroup.add(step);
    }

    // 7. Custom GLSL SSR-Inspired Fresnel Realistic Pool Water
    const waterGeo = new THREE.PlaneGeometry(map.width - 0.06, map.length - 0.06, 28, 34);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterShaderMat);
    this.waterMesh.renderOrder = 5;
    this.waterMesh.userData = { surface: 'water' };
    this.worldGroup.add(this.waterMesh);
    this.updateWaterVisual();

    // 8. Pump & Filter Station (pools only) + Twin Recycling Station (all maps!)
    const isPool = map.jobKind === 'pool';
    if (this.waterMesh) this.waterMesh.visible = isPool && snapshot.water.level > 0.015;
    if (this.causticsMesh) this.causticsMesh.visible = isPool;

    if (isPool) {
      this.pumpRig = createPumpStation(this.shadowTex);
      this.pumpWorldPos.set(-(halfW + 3.4), 0, -halfL * 0.35);
      this.pumpRig.group.position.copy(this.pumpWorldPos);
      this.pumpRig.group.rotation.y = Math.PI / 2;
      this.worldGroup.add(this.pumpRig.group);

      this.pumpBeaconMesh = new THREE.Group();
      const chevronMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 1.1,
        roughness: 0.25,
      });
      const chevron = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), chevronMat);
      chevron.scale.set(0.9, 1.35, 0.9);
      this.pumpBeaconMesh.add(chevron);
      const beaconRing = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.42, 20),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
      );
      beaconRing.rotation.x = -Math.PI / 2;
      beaconRing.position.y = -2.25;
      this.pumpBeaconMesh.add(beaconRing);
      this.pumpBeaconMesh.position.set(this.pumpWorldPos.x, 2.35, this.pumpWorldPos.z);
      this.worldGroup.add(this.pumpBeaconMesh);
    } else {
      this.pumpRig = null;
      this.pumpBeaconMesh = null;
      this.pumpWorldPos.set(999, 0, 999);
    }

    // Twin Recycling Station (Blue Plastic + Green Organic)
    const recycleRig = createRecyclingStation();
    this.recycleWorldPos.set(halfW + 3.4, 0, halfL * 0.56);
    recycleRig.group.position.copy(this.recycleWorldPos);
    recycleRig.group.rotation.y = -Math.PI / 2;
    this.worldGroup.add(recycleRig.group);
    this.recycleBeaconMesh = recycleRig.beacon;

    // 9. Autonomous Pool Robot (pools only)
    this.robotMesh = createPoolRobot();
    this.robotMesh.position.set(0, -depth + 0.02, 0);
    this.robotMesh.visible = isPool && snapshot.robotActive;
    this.worldGroup.add(this.robotMesh);

    // 10. Architectural Landmarks & Foliage
    this.buildEnvironmentLandmarks(snapshot.mapId, halfW, halfL, depth);

    // 11. Restoration Decor & Fountains (pools only)
    if (isPool) {
      this.rebuildRestorationDecor(snapshot.restoration, halfW, halfL);
    }

    // 12. Dense Debris & Lost Treasures
    this.rebuildDebrisAndLost(snapshot);

    // 13. Paint high-detail procedural dirt canvases
    this.repaintAllDirt();

    // 14. Sync 3D hired AI crew rigs & clear previous basket
    this.basket = { plastic: 0, organic: 0, max: 25 };
    this.syncStaffRigs();

    // Start player on south edge looking straight toward the target site!
    this.playerPos.set(-1.4, 0, halfL + 1.55);
    this.camYaw = -0.14;
    this.camPitch = isPool ? -0.34 : -0.16;
    this.playerYaw = Math.PI;
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.camCurrentPos.set(this.playerPos.x, 1.66, this.playerPos.z);
    this.camDist = map.id === 'olympic' ? 21 : map.id === 'hotel' ? 17.5 : isPool ? 14.5 : 11.5;
  }

  private buildEnvironmentLandmarks(mapId: MapId, halfW: number, halfL: number, depth: number) {
    const stuccoSet = createStuccoTextures(mapId === 'olympic' ? '#9fa9b3' : '#bfa98e', this.maxAniso);
    const roofSet = createTerracottaRoofTextures(this.maxAniso, 6, 3);
    const woodSet = createWoodTextures('#5a3920', this.maxAniso, 2, 2);
    const stoneSet = createMasonryWallTextures(this.maxAniso, 6, 2);
    const warmWinTex = createWindowInteriorTexture(true);
    const coolWinTex = createWindowInteriorTexture(false);

    const villaMat = new THREE.MeshStandardMaterial({
      map: stuccoSet.map,
      normalMap: stuccoSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      color: 0xffffff,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: roofSet.map,
      normalMap: roofSet.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.82,
      color: mapId === 'hotel' ? 0x627386 : 0xffffff,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodSet.map,
      normalMap: woodSet.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.8,
    });
    const stoneWallMat = new THREE.MeshStandardMaterial({
      map: stoneSet.map,
      normalMap: stoneSet.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.92,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xa6947c, roughness: 0.82 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1b2229, roughness: 0.42, metalness: 0.78 });
    const glassBalMat = new THREE.MeshPhysicalMaterial({
      color: 0x7cb8d8,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.2,
      side: THREE.DoubleSide,
    });
    const warmWinMat = new THREE.MeshStandardMaterial({
      map: warmWinTex,
      emissive: 0xffb35c,
      emissiveMap: warmWinTex,
      emissiveIntensity: 0.35,
      roughness: 0.14,
      metalness: 0.4,
    });
    const coolWinMat = new THREE.MeshStandardMaterial({
      map: coolWinTex,
      roughness: 0.12,
      metalness: 0.55,
    });

    if (mapId === 'backyard') {
      // === GRAND 2-STORY MEDITERRANEAN VILLA ===
      const villa = new THREE.Group();
      const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(24, 4.4, 7.6), villaMat);
      lowerBody.position.set(0, 2.2, 0);
      lowerBody.castShadow = true;
      lowerBody.receiveShadow = true;
      villa.add(lowerBody);

      // Stacked stone base plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(24.5, 0.72, 8.1), stoneWallMat);
      plinth.position.set(0, 0.36, 0);
      plinth.receiveShadow = true;
      villa.add(plinth);

      // Upper 2nd floor recessed master suite
      const upperBody = new THREE.Mesh(new THREE.BoxGeometry(19.5, 3.8, 6.4), villaMat);
      upperBody.position.set(0, 6.2, -0.45);
      upperBody.castShadow = true;
      upperBody.receiveShadow = true;
      villa.add(upperBody);

      // Mid floor cornice ledge & balcony slab
      const balcony = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.34, 2.8), trimMat);
      balcony.position.set(0, 4.45, 3.45);
      balcony.castShadow = true;
      balcony.receiveShadow = true;
      villa.add(balcony);

      // Wrought-iron balcony railing
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.08, 0.08), ironMat);
      railTop.position.set(0, 5.45, 4.78);
      villa.add(railTop);
      for (let i = -20; i <= 20; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.96, 0.045), ironMat);
        bar.position.set(i * 0.5, 4.96, 4.78);
        villa.add(bar);
      }

      // Proper symmetric pitched Mediterranean terracotta gable roof (replaces warped cone pyramid)
      const mainRoof = createPitchedMediterraneanRoof(19.6, 6.6, 3.05, roofMat, villaMat, trimMat, ironMat);
      mainRoof.position.set(0, 8.02, -0.45);
      villa.add(mainRoof);

      // Sloped side terrace wing roofs matching the main pitch
      [-10.1, 10.1].forEach((ex) => {
        const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 8.1), roofMat);
        wingRoof.position.set(ex, 4.78, 0.05);
        wingRoof.rotation.x = 0.22;
        wingRoof.castShadow = true;
        wingRoof.receiveShadow = true;
        villa.add(wingRoof);
      });

      // Stone chimney stack with terracotta cap collar
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.75, 1.15), stoneWallMat);
      chimney.position.set(6.8, 9.85, -1.35);
      chimney.castShadow = true;
      villa.add(chimney);
      const chimCap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 1.42), trimMat);
      chimCap.position.set(6.8, 11.28, -1.35);
      villa.add(chimCap);

      // Ground-floor French doors & glowing interior windows with louver shutters
      [-7.2, -2.4, 2.4, 7.2].forEach((wx, idx) => {
        const win = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.05, 0.14), idx === 1 || idx === 2 ? warmWinMat : coolWinMat);
        win.position.set(wx, 2.15, 3.82);
        villa.add(win);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.26), trimMat);
        frame.position.set(wx, 3.74, 3.85);
        villa.add(frame);
        // Wooden shutters flanking window
        [-1.62, 1.62].forEach((sx) => {
          const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 2.95, 0.08), woodMat);
          shutter.position.set(wx + sx, 2.15, 3.86);
          villa.add(shutter);
        });
      });

      // Upper floor balcony windows
      [-5.6, 0, 5.6].forEach((wx, idx) => {
        const win = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 0.14), idx === 1 ? warmWinMat : coolWinMat);
        win.position.set(wx, 6.0, 2.78);
        villa.add(win);
        [-1.52, 1.52].forEach((sx) => {
          const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.35, 0.08), woodMat);
          shutter.position.set(wx + sx, 6.0, 2.82);
          villa.add(shutter);
        });
      });

      // Deep slatted cedar pergola lounge attached to villa terrace
      [-8.5, -2.8, 2.8, 8.5].forEach((px) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.85, 0.26), woodMat);
        post.position.set(px, 1.92, 7.6);
        post.castShadow = true;
        villa.add(post);
        const pBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.52), stoneWallMat);
        pBase.position.set(px, 0.18, 7.6);
        villa.add(pBase);
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(18.6, 0.26, 0.32), woodMat);
      beam.position.set(0, 3.86, 7.6);
      beam.castShadow = true;
      villa.add(beam);
      for (let i = 0; i < 12; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(18.2, 0.12, 0.24), woodMat);
        slat.position.set(0, 4.02, 4.1 + i * 0.33);
        slat.castShadow = true;
        villa.add(slat);
      }

      // Warm hanging Edison string lights across the pergola front
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffa726, emissiveIntensity: 1.9 });
      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-8.5, 3.65, 7.6),
        new THREE.Vector3(-4.2, 3.15, 7.6),
        new THREE.Vector3(0, 3.45, 7.6),
        new THREE.Vector3(4.2, 3.15, 7.6),
        new THREE.Vector3(8.5, 3.65, 7.6),
      ]);
      villa.add(new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 28, 0.015, 5, false), ironMat));
      for (let i = 1; i <= 11; i++) {
        const bp = wireCurve.getPoint(i / 12);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), bulbMat);
        bulb.position.copy(bp);
        bulb.position.y -= 0.08;
        villa.add(bulb);
      }

      villa.position.set(0, 0, -(halfL + 11.4));
      this.worldGroup.add(villa);

      // Outdoor BBQ kitchen & bar on east terrace
      const bbq = createLoungeBar();
      bbq.position.set(halfW + 4.8, 0, -halfL * 0.45);
      bbq.rotation.y = -Math.PI / 2;
      this.worldGroup.add(bbq);

      // Outdoor cedar shower near ladder corner
      const shower = createOutdoorShower();
      shower.position.set(halfW + 5.6, 0, halfL * 0.55);
      shower.rotation.y = -Math.PI / 2;
      this.worldGroup.add(shower);

      // Sunken firepit lounge patio & pergola dining corner on expanded west/south courtyard
      const firepitMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 });
      const fireRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.26, 10, 22), stoneWallMat);
      fireRing.rotation.x = Math.PI / 2;
      fireRing.position.set(-(halfW + 5.8), 0.22, halfL * 0.48);
      fireRing.castShadow = true;
      this.worldGroup.add(fireRing);
      const ember = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.68, 0.14, 16),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.9, roughness: 0.6 }),
      );
      ember.position.set(-(halfW + 5.8), 0.18, halfL * 0.48);
      this.worldGroup.add(ember);
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const bench = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.42, 0.56), woodMat);
        bench.position.set(-(halfW + 5.8) + Math.cos(ang) * 2.25, 0.21, halfL * 0.48 + Math.sin(ang) * 2.25);
        bench.rotation.y = -ang + Math.PI / 2;
        bench.castShadow = true;
        this.worldGroup.add(bench);
      }

      // Wooden garden gazebo on east-south corner
      const gazX = halfW + 5.8;
      const gazZ = halfL * 0.22;
      const gazFloor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 4.2), woodMat);
      gazFloor.position.set(gazX, 0.07, gazZ);
      gazFloor.receiveShadow = true;
      this.worldGroup.add(gazFloor);
      [[-1.85, -1.85], [1.85, -1.85], [-1.85, 1.85], [1.85, 1.85]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.95, 0.2), woodMat);
        post.position.set(gazX + px, 1.54, gazZ + pz);
        post.castShadow = true;
        this.worldGroup.add(post);
      });
      const gazRoof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 1.35, 4), roofMat);
      gazRoof.rotation.y = Math.PI / 4;
      gazRoof.position.set(gazX, 3.65, gazZ);
      gazRoof.castShadow = true;
      this.worldGroup.add(gazRoof);
      const table = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.08, 16), trimMat);
      table.position.set(gazX, 0.78, gazZ);
      table.castShadow = true;
      this.worldGroup.add(table);
      const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.74, 10), ironMat);
      tableLeg.position.set(gazX, 0.39, gazZ);
      this.worldGroup.add(tableLeg);

      // Stepping stone walkway encircling the south deck
      for (let i = -6; i <= 6; i++) {
        const stone = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.78), firepitMat);
        stone.position.set(i * 1.9, 0.015, halfL + 6.8);
        stone.receiveShadow = true;
        this.worldGroup.add(stone);
      }

      // Natural stone masonry privacy perimeter walls expanded outward
      [-halfW - 10.6, halfW + 10.6].forEach((gx) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.25, halfL * 2 + 22), stoneWallMat);
        wall.position.set(gx, 1.12, 0);
        wall.receiveShadow = true;
        wall.castShadow = true;
        this.worldGroup.add(wall);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, halfL * 2 + 22.2), trimMat);
        cap.position.set(gx, 2.3, 0);
        this.worldGroup.add(cap);
      });
      const southWall = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 21.8, 1.65, 0.6), stoneWallMat);
      southWall.position.set(0, 0.82, halfL + 10.8);
      southWall.receiveShadow = true;
      southWall.castShadow = true;
      this.worldGroup.add(southWall);

      // Framed glass balustrade panels flanking the villa entry terrace
      [-halfW + 2.5, halfW - 2.5].forEach((bx) => {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.0, 0.06), glassBalMat);
        pane.position.set(bx, 0.55, -(halfL + 4.2));
        this.worldGroup.add(pane);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(4.92, 0.07, 0.1), ironMat);
        rail.position.set(bx, 1.08, -(halfL + 4.2));
        this.worldGroup.add(rail);
        const bRail = new THREE.Mesh(new THREE.BoxGeometry(4.92, 0.06, 0.1), ironMat);
        bRail.position.set(bx, 0.08, -(halfL + 4.2));
        this.worldGroup.add(bRail);
        [-2.42, 0, 2.42].forEach((ox) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.12, 0.1), ironMat);
          post.position.set(bx + ox, 0.56, -(halfL + 4.2));
          this.worldGroup.add(post);
        });
      });

      // Flowering stone planter beds around the courtyard perimeter (clear of firepit, gazebo & walkway)
      [
        [-halfW - 8.4, -halfL * 0.62, Math.PI / 2, 4.4],
        [-halfW - 8.8, halfL * 0.02, Math.PI / 2, 4.6],
        [halfW + 8.8, -halfL * 0.56, Math.PI / 2, 4.6],
        [-4.8, halfL + 9.4, 0, 4.6],
        [4.8, halfL + 9.4, 0, 4.6],
      ].forEach(([px, pz, ry, len]) => {
        const planter = createFlowerPlanter(len, true);
        planter.position.set(px, 0, pz);
        planter.rotation.y = ry;
        this.worldGroup.add(planter);
      });

      // Garden bollard lights ringing the pool deck
      [
        [-halfW - 2.8, -halfL - 2.5],
        [halfW + 2.8, -halfL - 2.5],
        [-halfW - 2.8, halfL + 2.5],
        [halfW + 2.8, halfL + 2.5],
        [halfW + 3.2, 0],
        [-halfW - 3.2, halfL * 0.35],
      ].forEach(([lx, lz]) => {
        const bl = createBollardLight();
        bl.position.set(lx, 0, lz);
        this.worldGroup.add(bl);
      });

      // Rich layered Mediterranean cypress & gnarled olive grove
      const trees: Array<[number, number, number, 'cypress' | 'olive']> = [
        [-halfW - 7.4, -halfL - 4.8, 1.4, 'cypress'],
        [-halfW - 7.6, -halfL + 2.5, 1.28, 'cypress'],
        [halfW + 7.4, -halfL - 4.5, 1.35, 'cypress'],
        [halfW + 7.6, -halfL + 2.2, 1.22, 'cypress'],
        [halfW + 7.2, -1.5, 1.28, 'olive'],
        [halfW + 7.1, halfL + 2.8, 1.18, 'olive'],
        [-halfW - 7.1, halfL + 3.0, 1.25, 'olive'],
        [-halfW - 7.4, -5.8, 1.3, 'cypress'],
        [-halfW - 14.0, -halfL - 2.0, 1.65, 'olive'],
        [halfW + 14.5, -halfL + 4.0, 1.55, 'cypress'],
        [halfW + 13.0, halfL + 8.0, 1.6, 'olive'],
        [-halfW - 13.0, halfL + 9.0, 1.5, 'cypress'],
      ];
      for (const [tx, tz, ts, kind] of trees) {
        const t = createMediterraneanTree(ts, kind);
        t.position.set(tx, 0, tz);
        this.worldGroup.add(t);
      }
    } else if (mapId === 'hotel') {
      // === 3-STORY MARINA VISTA RESORT & WATERFALL COURTYARD ===
      const hotel = new THREE.Group();
      const mainBlock = new THREE.Mesh(new THREE.BoxGeometry(34, 11.2, 8.8), villaMat);
      mainBlock.position.y = 5.6;
      mainBlock.castShadow = true;
      mainBlock.receiveShadow = true;
      hotel.add(mainBlock);

      const roofOver = new THREE.Mesh(new THREE.BoxGeometry(36.4, 0.75, 11.2), roofMat);
      roofOver.position.set(0, 11.55, 1.1);
      roofOver.castShadow = true;
      hotel.add(roofOver);

      // 3 floors of glowing suite windows & cantilevered glass balconies
      for (let floor = 0; floor < 3; floor++) {
        const fy = 2.0 + floor * 3.55;
        if (floor > 0) {
          const slab = new THREE.Mesh(new THREE.BoxGeometry(34.6, 0.25, 2.2), trimMat);
          slab.position.set(0, fy - 1.4, 4.9);
          slab.castShadow = true;
          hotel.add(slab);
          const balGlass = new THREE.Mesh(new THREE.BoxGeometry(34.2, 0.95, 0.08), glassBalMat);
          balGlass.position.set(0, fy - 0.85, 5.95);
          hotel.add(balGlass);
        }
        for (let i = -4; i <= 4; i++) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.65, 0.14), (i + floor) % 2 === 0 ? warmWinMat : coolWinMat);
          win.position.set(i * 3.45, fy, 4.42);
          hotel.add(win);
        }
      }

      // Grand porte-cochere lobby overhang
      const lobbyRoof = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.45, 4.2), ironMat);
      lobbyRoof.position.set(0, 3.85, 6.2);
      lobbyRoof.castShadow = true;
      hotel.add(lobbyRoof);
      hotel.position.set(0, 0, -(halfL + 13.5));
      this.worldGroup.add(hotel);

      // Tiered Natural Stone Waterfall Feature Wall right behind north pool edge
      const wfWall = new THREE.Mesh(new THREE.BoxGeometry(9.5, 3.6, 1.6), stoneWallMat);
      wfWall.position.set(0, 1.8, -(halfL + 1.8));
      wfWall.castShadow = true;
      wfWall.receiveShadow = true;
      this.worldGroup.add(wfWall);
      const wfSheet = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 3.1),
        new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.56, roughness: 0.08, side: THREE.DoubleSide }),
      );
      wfSheet.position.set(0, 1.55, -(halfL + 0.95));
      this.worldGroup.add(wfSheet);

      // 4 Draped Beach Cabanas flanking pool promenade
      [
        [-(halfW + 5.2), -halfL * 0.45, Math.PI / 2],
        [-(halfW + 5.2), halfL * 0.35, Math.PI / 2],
        [halfW + 5.2, -halfL * 0.45, -Math.PI / 2],
        [halfW + 5.2, halfL * 0.35, -Math.PI / 2],
      ].forEach(([cx, cz, ry]) => {
        const cab = createBeachCabana();
        cab.position.set(cx, 0, cz);
        cab.rotation.y = ry;
        this.worldGroup.add(cab);
      });

      const poolBar = createLoungeBar();
      poolBar.position.set(halfW + 4.8, 0, -halfL + 3.2);
      poolBar.rotation.y = -Math.PI / 2;
      this.worldGroup.add(poolBar);

      // Palm-lined resort avenue
      for (let i = -2; i <= 2; i++) {
        const pz = i * (halfL * 0.48);
        const pL = createMediterraneanTree(1.15 + (Math.abs(i) % 2) * 0.14, 'palm');
        pL.position.set(-(halfW + 8.0), 0, pz);
        this.worldGroup.add(pL);
        const pR = createMediterraneanTree(1.18 + ((i + 1) % 2) * 0.12, 'palm');
        pR.position.set(halfW + 8.0, 0, pz);
        this.worldGroup.add(pR);
      }
      [-halfW - 3.0, halfW + 3.0].forEach((lx) => {
        [-halfL * 0.65, 0, halfL * 0.65].forEach((lz) => {
          const bl = createBollardLight();
          bl.position.set(lx, 0, lz);
          this.worldGroup.add(bl);
        });
      });
    } else if (mapId === 'car') {
      // === CLASSIC CAR DETAILING WASH BAY ===
      const suv = createWashableCarModel();
      suv.position.set(0, 0.02, 0);
      this.worldGroup.add(suv);
      this.registerWashableAssets(suv, 'mud');

      // Open steel wash-bay canopy gantry overhead
      const gantryMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.6 });
      const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.28, 13.5), gantryMat);
      canopyRoof.position.set(0, 5.2, 0);
      canopyRoof.castShadow = true;
      this.worldGroup.add(canopyRoof);
      [[-4.9, -6.4], [4.9, -6.4], [-4.9, 6.4], [4.9, 6.4]].forEach(([px, pz]) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.2, 0.28), gantryMat);
        col.position.set(px, 2.6, pz);
        col.castShadow = true;
        this.worldGroup.add(col);
      });
      // Garage tool back wall & hose reel backdrop
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(13.5, 4.4, 0.5), stoneWallMat);
      backWall.position.set(0, 2.2, -(halfL + 3.2));
      backWall.receiveShadow = true;
      this.worldGroup.add(backWall);
      [-halfW - 2.6, halfW + 2.6].forEach((lx) => {
        const bl = createBollardLight();
        bl.position.set(lx, 0, halfL * 0.4);
        this.worldGroup.add(bl);
      });
    } else if (mapId === 'camper') {
      // === ADVENTURE CAMPER VAN CAMPSITE ===
      const camper = createWashableCamperModel();
      camper.position.set(0, 0.02, -0.6);
      this.worldGroup.add(camper);
      this.registerWashableAssets(camper, 'mud');

      // Pine grove surrounding campsite
      [[-halfW - 4.8, -5], [-halfW - 5.5, 3], [halfW + 5.8, -4], [halfW + 5.2, 5], [-4.5, -halfL - 5], [5, -halfL - 4.5]].forEach(([tx, tz]) => {
        const t = createMediterraneanTree(1.05 + (Math.abs(tx) % 2) * 0.16, 'cypress');
        t.position.set(tx, 0, tz);
        this.worldGroup.add(t);
      });
      // Campfire ring beside awning
      const fireRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.2, 8, 16), stoneWallMat);
      fireRing.rotation.x = Math.PI / 2;
      fireRing.position.set(halfW + 2.2, 0.16, -2.5);
      this.worldGroup.add(fireRing);
      const ember = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.48, 0.12, 12),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.0 }),
      );
      ember.position.set(halfW + 2.2, 0.12, -2.5);
      this.worldGroup.add(ember);
    } else if (mapId === 'house_facade') {
      // === STONE HOUSE FACADE & COURTYARD RESTORATION ===
      const house = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(20, 7.6, 7.2), villaMat);
      body.userData.washableAsset = true;
      body.position.set(0, 3.8, 0);
      body.castShadow = true;
      body.receiveShadow = true;
      house.add(body);
      const roof = createPitchedMediterraneanRoof(20.6, 7.6, 3.2, roofMat, villaMat, trimMat, ironMat);
      roof.position.set(0, 7.6, 0);
      house.add(roof);
      [-6.5, 0, 6.5].forEach((wx) => {
        const win = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 0.14), warmWinMat);
        win.position.set(wx, 5.1, 3.62);
        house.add(win);
      });
      const door = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.1, 0.16), woodMat);
      door.position.set(0, 1.55, 3.62);
      house.add(door);
      house.position.set(0, 0, -(halfL + 4.4));
      this.worldGroup.add(house);
      this.registerWashableAssets(house, 'algae');

      [-halfW - 4.8, halfW + 4.8].forEach((tx) => {
        const tree = createMediterraneanTree(1.12, 'olive');
        tree.position.set(tx, 0, -2);
        this.worldGroup.add(tree);
      });
    } else {
      // === NATIONAL OLYMPIC NATATORIUM & STADIUM COMPLEX ===
      const tower = createDivingTower();
      tower.position.set(0, 0, -(halfL + 2.8));
      this.worldGroup.add(tower);

      // 8 Starting Blocks at both ends
      for (let i = 0; i < 8; i++) {
        const bx = -halfW + (halfW * 2 / 8) * (i + 0.5);
        const sbS = createStartingBlock(i + 1);
        sbS.position.set(bx, 0, halfL + 0.65);
        sbS.rotation.y = Math.PI;
        this.worldGroup.add(sbS);
        const sbN = createStartingBlock(i + 1);
        sbN.position.set(bx, 0, -(halfL + 0.65));
        this.worldGroup.add(sbN);
      }

      // 7 Floating Lane-Divider Ropes
      const ropeBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 });
      const ropeRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
      for (let lane = 1; lane < 8; lane++) {
        const lx = -halfW + (halfW * 2 / 8) * lane;
        const rope = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, halfL * 2 - 0.5, 6),
          lane === 1 || lane === 7 ? ropeRed : ropeBlue,
        );
        rope.rotation.x = Math.PI / 2;
        rope.position.set(lx, -depth + 0.04 + this.pool.water.level * (depth - 0.16), 0);
        this.worldGroup.add(rope);
      }

      // Dual 6-tier Spectator Grandstands with colored seating bands
      const concMat = new THREE.MeshStandardMaterial({ color: 0x6f7984, roughness: 0.88 });
      const seatColors = [0x0284c7, 0x0369a1, 0x0f172a, 0xd97706];
      [-1, 1].forEach((side) => {
        const stand = new THREE.Group();
        for (let r = 0; r < 6; r++) {
          const tier = new THREE.Mesh(new THREE.BoxGeometry(halfL * 1.9, 0.72, 1.25), concMat);
          tier.position.set(0, 0.36 + r * 0.72, -r * 1.2);
          tier.castShadow = true;
          tier.receiveShadow = true;
          stand.add(tier);
          const seatStrip = new THREE.Mesh(
            new THREE.BoxGeometry(halfL * 1.84, 0.18, 0.55),
            new THREE.MeshStandardMaterial({ color: seatColors[r % seatColors.length], roughness: 0.6 }),
          );
          seatStrip.position.set(0, 0.78 + r * 0.72, -r * 1.2 + 0.15);
          stand.add(seatStrip);
        }
        stand.position.set(side * (halfW + 8.6), 0, 0);
        stand.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
        this.worldGroup.add(stand);
      });

      // Massive Overhead Arched Steel Roof Trusses
      const archMat = new THREE.MeshStandardMaterial({ color: 0x2c3642, roughness: 0.42, metalness: 0.82 });
      for (let i = -2; i <= 2; i++) {
        const az = i * (halfL * 0.46);
        const archCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-(halfW + 15.5), 0, az),
          new THREE.Vector3(-(halfW + 11.5), 11.5, az),
          new THREE.Vector3(0, 15.5, az),
          new THREE.Vector3(halfW + 11.5, 11.5, az),
          new THREE.Vector3(halfW + 15.5, 0, az),
        ]);
        const truss = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.34, 8, false), archMat);
        truss.castShadow = true;
        this.worldGroup.add(truss);
      }

      // LED Digital Scoreboard Tower
      const sbTex = createScoreboardTexture();
      const sbFrame = new THREE.Mesh(new THREE.BoxGeometry(11.6, 4.4, 0.7), ironMat);
      sbFrame.position.set(0, 7.6, -(halfL + 8.8));
      this.worldGroup.add(sbFrame);
      const sbScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(11, 3.8),
        new THREE.MeshStandardMaterial({ map: sbTex, emissive: 0xffffff, emissiveMap: sbTex, emissiveIntensity: 0.65 }),
      );
      sbScreen.position.set(0, 7.6, -(halfL + 8.4));
      this.worldGroup.add(sbScreen);

      // Stadium Floodlight Masts
      const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xffd796, emissiveIntensity: 1.75 });
      [
        [-halfW - 6.8, -halfL - 5.2],
        [halfW + 6.8, -halfL - 5.2],
        [-halfW - 6.8, halfL + 5.2],
        [halfW + 6.8, halfL + 5.2],
      ].forEach(([lx, lz]) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 12.5, 8), archMat);
        pole.position.set(lx, 6.25, lz);
        pole.castShadow = true;
        this.worldGroup.add(pole);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 0.35), lampMat);
        lamp.position.set(lx, 12.5, lz);
        lamp.lookAt(0, -depth, 0);
        this.worldGroup.add(lamp);
      });
    }
  }

  private registerWashableAssets(root: THREE.Object3D, dirtType: DirtType) {
    const grimeColors: Partial<Record<DirtType, number>> = {
      mud: 0x5b4636,
      algae: 0x526144,
      lime: 0x8a8876,
      rust: 0x75412d,
      oil: 0x272d32,
      stain: 0x62544a,
    };
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !object.userData.washableAsset) return;
      if (Array.isArray(object.material) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
      const material = object.material.clone();
      object.material = material;
      const cleanColor = material.color.clone();
      const grimeColor = new THREE.Color(grimeColors[dirtType] ?? 0x5b4636);
      material.color.copy(cleanColor).lerp(grimeColor, 0.62);
      const id = `asset-${this.nextWashableAssetId++}`;
      const target: WashableAssetTarget = { id, mesh: object, material, cleanColor, grimeColor, dirtType, dirtRemaining: 1 };
      object.userData.surface = 'asset';
      object.userData.assetTargetId = id;
      this.washableAssets.set(id, target);
      this.cleanTargets.push(object);
    });
  }

  private rebuildRestorationDecor(rest: RestorationState, halfW: number, halfL: number) {
    this.clearGroup(this.decorGroup);
    this.clearGroup(this.fountainGroup);

    if (rest.loungers) {
      [-halfL * 0.32, halfL * 0.25].forEach((z) => {
        const l = createSunLounger();
        l.position.set(halfW + 2.4, 0, z);
        l.rotation.y = Math.PI / 2;
        this.decorGroup.add(l);
      });
      const lWest = createSunLounger();
      lWest.position.set(-(halfW + 2.5), 0, halfL * 0.42);
      lWest.rotation.y = -Math.PI / 2;
      this.decorGroup.add(lWest);
    }

    if (rest.umbrella) {
      const u1 = createUmbrella();
      u1.position.set(halfW + 2.6, 0, -0.35);
      this.decorGroup.add(u1);
      const u2 = createUmbrella();
      u2.position.set(-(halfW + 2.7), 0, halfL * 0.48);
      this.decorGroup.add(u2);
    }

    if (rest.fountain) {
      const nozzleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.85 });
      const jetMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.72 });
      [-1, 1].forEach((side) => {
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.42, 12), nozzleMat);
        nozzle.position.set(side * (halfW + 0.22), 0.21, 0);
        this.fountainGroup.add(nozzle);

        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * (halfW + 0.12), 0.38, 0),
          new THREE.Vector3(side * (halfW * 0.62), 1.85, 0),
          new THREE.Vector3(side * (halfW * 0.25), -0.1, 0),
        ]);
        const arc = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.055, 8, false), jetMat);
        this.fountainGroup.add(arc);
      });
    }
  }

  private rebuildDebrisAndLost(snapshot: RoomPoolSnapshot) {
    for (const m of this.debrisMeshes.values()) this.worldGroup.remove(m);
    for (const m of this.lostMeshes.values()) this.worldGroup.remove(m);
    this.debrisMeshes.clear();
    this.lostMeshes.clear();

    const map = MAPS[snapshot.mapId];
    for (const d of snapshot.debris) {
      if (d.collected) continue;
      const g = createDebrisMesh(d);
      g.userData = { debrisId: d.id };
      g.position.set(d.x, d.floating ? this.getWaterSurfaceY() : -map.depth + 0.08, d.z);
      this.worldGroup.add(g);
      this.debrisMeshes.set(d.id, g);
    }

    for (const li of snapshot.lostItems) {
      if (li.found) continue;
      const g = createLostItemMesh(li);
      g.userData = { lostId: li.id };
      g.position.set(li.x, -map.depth + 0.1, li.z);
      this.worldGroup.add(g);
      this.lostMeshes.set(li.id, g);
    }
  }

  private getWaterSurfaceY(): number {
    const map = MAPS[this.pool.mapId];
    return -map.depth + 0.02 + this.pool.water.level * (map.depth - 0.16);
  }

  private updateWaterVisual() {
    if (!this.waterMesh) return;
    const isBefore = this.showcaseMode === 'before';
    const isAfter = this.showcaseMode === 'after';

    const level = isBefore ? 0.96 : isAfter ? 0.98 : this.pool.water.level;
    const turb = isBefore ? 0.94 : isAfter ? 0.03 : this.pool.water.turbidity;

    this.waterMesh.visible = level > 0.015;
    const map = MAPS[this.pool.mapId];
    this.waterMesh.position.y = -map.depth + 0.02 + level * (map.depth - 0.16);

    const lp = LIGHT_FINISHES.find((l) => l.id === this.pool.restoration.light) ?? LIGHT_FINISHES[0];
    this.waterShaderMat.uniforms.uTurbidity.value = turb;
    this.waterShaderMat.uniforms.uRainRipple.value = this.pool.weather === 'rainy' ? 1.0 : 0.0;
    this.waterShaderMat.uniforms.uGlowColor.value.set(lp.color);
    this.waterShaderMat.uniforms.uGlowStrength.value = lp.id === 'off' ? 0.0 : 0.85;

    // Animated caustic glow strengthens beautifully as the pool turns crystal clear!
    if (this.causticsMat && this.causticsMesh) {
      const causticVis = (1 - turb) * level * 0.58;
      this.causticsMat.opacity = Math.max(0.0, causticVis);
      this.causticsMesh.visible = causticVis > 0.02;
    }
  }

  private repaintAllDirt() {
    if (this.showcaseMode === 'after') {
      this.floorDirtCtx.clearRect(0, 0, this.dirtTexW, this.dirtTexH);
      this.wallDirtCtx.clearRect(0, 0, WALL_TEX_W, WALL_TEX_H);
      this.floorDirtTex.needsUpdate = true;
      this.wallDirtTex.needsUpdate = true;
      return;
    }

    if (this.showcaseMode === 'before') {
      const fakeFloor = new Array<number>(this.pool.gridW * this.pool.gridH).fill(0.95);
      const fakeTypes = this.pool.floorType.map((t, i) => (i % 5 === 0 ? 1 : t));
      renderDirtOverlayCanvas(
        this.floorDirtCtx,
        fakeFloor,
        fakeTypes,
        null,
        this.pool.gridW,
        this.pool.gridH,
        this.dirtTexW,
        this.dirtTexH,
        false,
      );
      const fakeWall = new Array<number>(this.wallColsTotal * this.pool.wallRows).fill(0.94);
      renderDirtOverlayCanvas(
        this.wallDirtCtx,
        fakeWall,
        this.pool.wallType,
        null,
        this.wallColsTotal,
        this.pool.wallRows,
        WALL_TEX_W,
        WALL_TEX_H,
        true,
      );
      this.floorDirtTex.needsUpdate = true;
      this.wallDirtTex.needsUpdate = true;
      return;
    }

    renderDirtOverlayCanvas(
      this.floorDirtCtx,
      this.pool.floorDirt,
      this.pool.floorType,
      this.pool.floorFoam,
      this.pool.gridW,
      this.pool.gridH,
      this.dirtTexW,
      this.dirtTexH,
      false,
    );
    renderDirtOverlayCanvas(
      this.wallDirtCtx,
      this.pool.wallDirt,
      this.pool.wallType,
      null,
      this.wallColsTotal,
      this.pool.wallRows,
      WALL_TEX_W,
      WALL_TEX_H,
      true,
    );
    this.floorDirtTex.needsUpdate = true;
    this.wallDirtTex.needsUpdate = true;
  }

  public applyRestorationFinishes(rest: RestorationState, broadcast = false) {
    this.pool.restoration = { ...rest };
    const map = MAPS[this.pool.mapId];

    if (this.floorTileMat) {
      const tt = createPoolTileTextures(rest.tile, this.maxAniso, Math.round(map.width / 2), Math.round(map.length / 2));
      this.floorTileMat.map?.dispose();
      this.floorTileMat.normalMap?.dispose();
      this.floorTileMat.roughnessMap?.dispose();
      this.floorTileMat.aoMap?.dispose();
      this.floorTileMat.map = tt.map;
      this.floorTileMat.normalMap = tt.normalMap;
      this.floorTileMat.roughnessMap = tt.roughnessMap;
      this.floorTileMat.aoMap = tt.aoMap;
      this.floorTileMat.needsUpdate = true;
    }
    if (this.deckMat) {
      const dt = createDeckTextures(rest.deck, this.maxAniso, 4, 4);
      this.deckMat.map?.dispose();
      this.deckMat.normalMap?.dispose();
      this.deckMat.roughnessMap?.dispose();
      this.deckMat.aoMap?.dispose();
      this.deckMat.map = dt.map;
      this.deckMat.normalMap = dt.normalMap;
      this.deckMat.roughnessMap = dt.roughnessMap;
      this.deckMat.aoMap = dt.aoMap;
      this.deckMat.needsUpdate = true;
    }
    const lp = LIGHT_FINISHES.find((l) => l.id === rest.light) ?? LIGHT_FINISHES[0];
    for (const fm of this.lightFixtures) {
      fm.color.set(lp.id === 'off' ? '#64748b' : lp.color);
      fm.emissive.set(lp.id === 'off' ? '#000000' : lp.color);
      fm.emissiveIntensity = lp.id === 'off' ? 0 : 2.1;
    }
    for (const pl of this.underwaterLights) {
      pl.color.set(lp.color);
      pl.intensity = lp.id === 'off' ? 0 : 5.5;
    }

    this.updateWaterVisual();
    this.rebuildRestorationDecor(rest, map.width / 2, map.length / 2);
    if (broadcast) {
      this.cb.onNetworkSend({ type: 'restoration:set', patch: rest });
    }
    this.pushHud(true);
  }

  public applyAtmosphere(atm: AtmosphereId) {
    this.atmosphere = atm;
    const fog = this.scene.fog as THREE.FogExp2;
    // Remove old spot lights if any
    for (const sl of this.spotLights) this.scene.remove(sl);
    this.spotLights = [];

    if (atm === 'sunset') {
      fog.color.setHex(0xc2876b);
      fog.density = 0.0055;
      this.skyMat.uniforms.uZenithColor.value.setHex(0x3a4072);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0xe89a64);
      this.skyMat.uniforms.uCloudColor.value.setHex(0xf9c79b);
      this.sunLight.intensity = 1.65;
      this.sunLight.color.setHex(0xffb578);
      this.hemiLight.intensity = 0.68;
    } else if (atm === 'night_spot') {
      fog.color.setHex(0x0b1626);
      fog.density = 0.009;
      this.skyMat.uniforms.uZenithColor.value.setHex(0x060d18);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0x13263f);
      this.skyMat.uniforms.uCloudColor.value.setHex(0x1e3552);
      this.sunLight.intensity = 0.35;
      this.sunLight.color.setHex(0x88b4e6);
      this.hemiLight.intensity = 0.42;
      // Add overhead warm architectural spotlights illuminating the cleanable site
      [[-8, 9], [8, 9], [0, -6]].forEach(([sx, sz]) => {
        const spot = new THREE.SpotLight(0xfff0d1, 55, 36, Math.PI / 3.4, 0.55, 1.3);
        spot.position.set(sx, 11, sz);
        spot.target.position.set(0, 0, 0);
        this.scene.add(spot);
        this.scene.add(spot.target);
        this.spotLights.push(spot);
      });
    } else {
      this.applyWeather(this.pool.weather);
    }
    this.pushHud(true);
  }

  public startStoryContract(title: string, limitSec: number, atm: AtmosphereId, weather: WeatherId) {
    this.activeStoryTitle = title;
    this.storyTimeLeft = limitSec;
    this.applyWeather(weather);
    this.applyAtmosphere(atm);
    this.pushHud(true);
  }

  public clearStoryContract() {
    this.activeStoryTitle = null;
    this.storyTimeLeft = null;
    this.applyAtmosphere('day');
    this.pushHud(true);
  }

  public applyWeather(weather: WeatherId, broadcast = false) {
    this.pool.weather = weather;
    if (this.rainLines) this.rainLines.visible = weather === 'rainy' || weather === 'storm';
    if (this.dustPoints) this.dustPoints.visible = weather === 'sunny';
    this.godRaysGroup.visible = weather === 'sunny';

    const fog = this.scene.fog as THREE.FogExp2;
    if (weather === 'sunny') {
      fog.color.setHex(0x9bc0e3);
      fog.density = 0.0038;
      this.skyMat.uniforms.uZenithColor.value.setHex(0x2870c2);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0x9fc8ed);
      this.skyMat.uniforms.uCloudOpacity.value = 0.48;
      this.skyMat.uniforms.uCloudColor.value.setHex(0xf0f4f8);
      this.waterShaderMat.uniforms.uSkyZenith.value.setHex(0x2870c2);
      this.waterShaderMat.uniforms.uSkyHorizon.value.setHex(0x9fc8ed);
      this.sunLight.intensity = 2.05;
      this.sunLight.color.setHex(0xfff0d6);
      this.hemiLight.intensity = 0.85;
      this.godRayMat.uniforms.uOpacity.value = 0.05;
    } else if (weather === 'cloudy') {
      fog.color.setHex(0x98a6b5);
      fog.density = 0.0075;
      this.skyMat.uniforms.uZenithColor.value.setHex(0x52657a);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0x98a7b8);
      this.skyMat.uniforms.uCloudOpacity.value = 0.8;
      this.skyMat.uniforms.uCloudColor.value.setHex(0xcbd5df);
      this.waterShaderMat.uniforms.uSkyZenith.value.setHex(0x52657a);
      this.waterShaderMat.uniforms.uSkyHorizon.value.setHex(0x98a7b8);
      this.sunLight.intensity = 1.15;
      this.sunLight.color.setHex(0xdce4ed);
      this.hemiLight.intensity = 0.78;
    } else if (weather === 'storm') {
      fog.color.setHex(0x2f3c4c);
      fog.density = 0.018;
      this.skyMat.uniforms.uZenithColor.value.setHex(0x16202c);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0x364659);
      this.skyMat.uniforms.uCloudOpacity.value = 0.96;
      this.skyMat.uniforms.uCloudColor.value.setHex(0x56687c);
      this.waterShaderMat.uniforms.uSkyZenith.value.setHex(0x16202c);
      this.waterShaderMat.uniforms.uSkyHorizon.value.setHex(0x364659);
      this.sunLight.intensity = 0.58;
      this.sunLight.color.setHex(0x9bb2c9);
      this.hemiLight.intensity = 0.52;
    } else {
      fog.color.setHex(0x55687d);
      fog.density = 0.014;
      this.skyMat.uniforms.uZenithColor.value.setHex(0x2a3c52);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0x596d84);
      this.skyMat.uniforms.uCloudOpacity.value = 0.92;
      this.skyMat.uniforms.uCloudColor.value.setHex(0x8899ab);
      this.waterShaderMat.uniforms.uSkyZenith.value.setHex(0x2a3c52);
      this.waterShaderMat.uniforms.uSkyHorizon.value.setHex(0x596d84);
      this.sunLight.intensity = 0.78;
      this.sunLight.color.setHex(0xbccfe0);
      this.hemiLight.intensity = 0.65;
    }
    this.updateWaterVisual();
    if (broadcast) {
      this.cb.onNetworkSend({ type: 'weather:set', weather });
    }
    this.pushHud(true);
  }

  public setPhase(phase: GamePhase) {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase !== 'playing') {
      this.keys.clear();
      this.pointerDownLeft = false;
      this.draggingOrbit = false;
      this.streamBeam.visible = false;
      this.cursorRing.visible = false;
      this.fpRig.root.visible = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else {
      this.fpRig.root.visible = this.cameraMode === 'first';
      this.playerRig.root.visible = this.cameraMode === 'third';
      if (this.showcaseMode !== 'none') this.setShowcaseMode('none');
    }
    this.pushHud(true);
  }

  public setShowcaseMode(mode: 'none' | 'before' | 'after') {
    this.showcaseMode = mode;
    this.repaintAllDirt();
    this.updateWaterVisual();
  }

  public refreshCurrentToolModel() {
    const level = this.getSave().tools[this.activeTool]?.level ?? 1;
    this.fpRig.setTool(this.activeTool, level);
  }

  public setTool(tool: ToolId) {
    this.activeTool = tool;
    const level = this.getSave().tools[tool]?.level ?? 1;
    this.playerRig.setTool(tool);
    this.fpRig.setTool(tool, level);
    this.pushHud(true);
  }

  public setChemical(chem: ChemicalId) {
    this.activeChemical = chem;
    this.pushHud(true);
  }

  public toggleCameraMode() {
    this.cameraMode = this.cameraMode === 'first' ? 'third' : 'first';
    this.playerRig.root.visible = this.phase === 'playing' && this.cameraMode === 'third';
    this.fpRig.root.visible = this.phase === 'playing' && this.cameraMode === 'first';
    if (this.cameraMode === 'third') {
      this.camPitch = 0.56;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else {
      this.camPitch = -0.28;
    }
    this.pushHud(true);
  }

  public toggleRobot(active: boolean) {
    this.pool.robotActive = active;
    if (this.robotMesh) this.robotMesh.visible = active;
    this.cb.onNetworkSend({ type: 'robot:toggle', active });
    this.showToast(active ? 'Havuz robotu devreye alındı.' : 'Havuz robotu durduruldu.');
    this.pushHud(true);
  }

  public triggerWaterAction(action: 'drain' | 'fill' | 'stop' | 'balance' | 'clean_filter' | 'repair_pump') {
    const w = this.pool.water;
    this.audio.playPumpToggle();
    if (action === 'drain') {
      w.draining = true;
      w.filling = false;
      this.showToast('Su tahliyesi başlatıldı.');
    } else if (action === 'fill') {
      w.filling = true;
      w.draining = false;
      this.showToast('Temiz su dolduruluyor.');
    } else if (action === 'stop') {
      w.draining = false;
      w.filling = false;
    } else if (action === 'balance') {
      const save = this.getSave();
      if ((save.chemicals.balancer ?? 0) < 10) {
        this.showToast('Yetersiz Su Dengeleyici! Kimyasallar sekmesinden yenileyin.');
        return;
      }
      w.ph = Math.round((w.ph + (7.4 - w.ph) * 0.65) * 100) / 100;
      w.chlorine = Math.round(w.chlorine + (65 - w.chlorine) * 0.65);
      w.turbidity = Math.max(0.03, Math.round((w.turbidity - 0.18) * 100) / 100);
      this.cb.onConsumeChem('balancer', 12);
      this.showToast(`Su dengelendi! pH: ${w.ph.toFixed(1)}`);
    } else if (action === 'clean_filter') {
      w.filterHealth = 100;
      w.turbidity = Math.max(0.03, w.turbidity - 0.14);
      this.showToast('Kum filtresi temizlendi (%100).');
    } else if (action === 'repair_pump') {
      w.pumpHealth = 100;
      this.showToast('Pompa motoru onarıldı (%100).');
    }
    this.cb.onNetworkSend({ type: 'water:action', action });
    this.updateWaterVisual();
    this.pushHud(true);
  }

  public setRoomConnection(roomId: string | null, connected: boolean) {
    this.roomId = roomId;
    this.connected = connected;
    this.pushHud(true);
  }

  public syncRoomSnapshot(snapshot: RoomPoolSnapshot, selfId?: string | null) {
    this.roomId = snapshot.roomId;
    this.rebuildWorld(snapshot);
    this.applyWeather(snapshot.weather);
    this.syncRemotePlayers(snapshot.players, selfId);
    this.pushHud(true);
  }

  public syncRemotePlayers(players: RemotePlayer[], selfId?: string | null) {
    const alive = new Set<string>();
    for (const p of players) {
      if (selfId && p.id === selfId) continue;
      alive.add(p.id);
      this.upsertRemotePlayer(p);
    }
    for (const id of this.remoteRigs.keys()) {
      if (!alive.has(id)) this.removeRemotePlayer(id);
    }
  }

  public upsertRemotePlayer(p: RemotePlayer) {
    let rec = this.remoteRigs.get(p.id);
    if (!rec) {
      const rig = createPlayerAvatar(p.color, this.shadowTex);
      const tag = createNameSprite(p.name, p.color);
      tag.position.set(0, 2.15, 0);
      tag.renderOrder = 20;
      rig.root.add(tag);
      this.scene.add(rig.root);
      rec = { rig, tag, data: p };
      this.remoteRigs.set(p.id, rec);
    }
    rec.data = p;
    rec.rig.setTool(p.tool);
    this.pushHud(true);
  }

  public removeRemotePlayer(id: string) {
    const rec = this.remoteRigs.get(id);
    if (!rec) return;
    this.scene.remove(rec.rig.root);
    this.remoteRigs.delete(id);
    this.pushHud(true);
  }

  public applyRemoteFloorCells(cells: Array<{ idx: number; val: number; foam?: number }>) {
    for (const c of cells) {
      if (c.idx >= 0 && c.idx < this.pool.floorDirt.length) {
        this.pool.floorDirt[c.idx] = c.val;
        if (typeof c.foam === 'number') this.pool.floorFoam[c.idx] = c.foam;
        renderDirtOverlayCell(
          this.floorDirtCtx,
          this.pool.floorDirt,
          this.pool.floorType,
          this.pool.floorFoam,
          this.pool.gridW,
          this.pool.gridH,
          this.dirtTexW,
          this.dirtTexH,
          c.idx,
        );
      }
    }
    this.floorDirtTex.needsUpdate = true;
  }

  public applyRemoteWallCells(cells: Array<{ idx: number; val: number }>) {
    for (const c of cells) {
      if (c.idx >= 0 && c.idx < this.pool.wallDirt.length) {
        this.pool.wallDirt[c.idx] = c.val;
        renderDirtOverlayCell(
          this.wallDirtCtx,
          this.pool.wallDirt,
          this.pool.wallType,
          null,
          this.wallColsTotal,
          this.pool.wallRows,
          WALL_TEX_W,
          WALL_TEX_H,
          c.idx,
        );
      }
    }
    this.wallDirtTex.needsUpdate = true;
  }

  public applyRemoteDebrisCollected(id: string) {
    const item = this.pool.debris.find((d) => d.id === id);
    if (item) item.collected = true;
    const mesh = this.debrisMeshes.get(id);
    if (mesh) {
      this.worldGroup.remove(mesh);
      this.debrisMeshes.delete(id);
    }
  }

  public applyRemoteLostCollected(id: string) {
    const item = this.pool.lostItems.find((l) => l.id === id);
    if (item) item.found = true;
    const mesh = this.lostMeshes.get(id);
    if (mesh) {
      this.worldGroup.remove(mesh);
      this.lostMeshes.delete(id);
    }
  }

  public applyRemoteWater(water: RoomPoolSnapshot['water']) {
    this.pool.water = { ...water };
    this.updateWaterVisual();
  }

  public getPoolStats(): CleanStats {
    const base = computeCleanStats(this.pool);
    if (MAPS[this.pool.mapId].jobKind === 'pool') return base;
    const targets = Array.from(this.washableAssets.values());
    const assetPct = targets.length
      ? Math.round((1 - targets.reduce((sum, target) => sum + target.dirtRemaining, 0) / targets.length) * 100)
      : 100;
    const overallPct = Math.round(base.overallPct * 0.8 + assetPct * 0.2);
    return {
      ...base,
      assetPct,
      overallPct,
      stars: overallPct >= 96 ? 3 : overallPct >= 90 ? 2 : overallPct >= 82 ? 1 : 0,
      readyToFinish: base.readyToFinish && assetPct >= 90,
    };
  }

  public getPoolSnapshot(): RoomPoolSnapshot {
    return this.pool;
  }

  public applyAppearance(app: PlayerAppearance) {
    this.playerRig.setAppearance(app);
    this.fpRig.setAppearance(app);
  }

  public triggerEmote() {
    this.playerRig.triggerEmote();
    if (this.cameraMode === 'first') {
      this.showToast('El salladın! (3. şahıs görünüm: V)');
    }
  }

  public showToast(msg: string) {
    this.toastMsg = msg;
    this.toastTimer = 3.0;
    this.pushHud(true);
  }

  private spawnParticle(x: number, y: number, z: number, vx: number, vy: number, vz: number, hex: number, size = 0.9, maxLife = 0.45) {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.size = size;
    slot.color.setHex(hex);
  }

  private handleResize() {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(320, rect.width || window.innerWidth);
    const h = Math.max(240, rect.height || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  }

  private handleKeyDown(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (this.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.cb.onRequestStartFromTitle();
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      this.cb.onRequestPause();
      return;
    }
    if (e.code === 'KeyM') {
      this.audio.setMuted(!this.audio.isMuted());
      return;
    }

    if (this.phase !== 'playing') return;
    this.keys.add(e.code);

    const numMap: Record<string, ToolId> = {
      Digit1: 'skimmer',
      Digit2: 'brush',
      Digit3: 'sponge',
      Digit4: 'vacuum',
      Digit5: 'pressure',
      Digit6: 'foam',
      Digit7: 'chemical',
      Digit8: 'robot',
    };
    if (numMap[e.code]) {
      const targetTool = numMap[e.code];
      const save = this.getSave();
      if (save.tools[targetTool]?.unlocked) {
        if (targetTool === 'robot') {
          this.toggleRobot(!this.pool.robotActive);
        }
        this.setTool(targetTool);
      } else {
        this.showToast(`${TOOLS[targetTool].name} kilitli. Ekipman sekmesinden satın alın.`);
      }
    } else if (e.code === 'KeyV') {
      this.toggleCameraMode();
    } else if (e.code === 'KeyE') {
      this.tryQuickInteract();
    } else if (e.code === 'KeyR') {
      this.cb.onRequestQuickRepair?.(this.activeTool);
    } else if (e.code === 'KeyB') {
      this.cb.onRequestOpenTab?.('shop');
    } else if (e.code === 'KeyC') {
      this.cb.onRequestOpenTab?.('character');
    } else if (e.code === 'KeyJ') {
      this.cb.onRequestOpenTab?.('contracts');
    } else if (e.code === 'KeyG') {
      this.triggerEmote();
    } else if (e.code === 'KeyT' || e.code === 'Tab') {
      e.preventDefault();
      this.cb.onRequestToggleDock?.();
    } else if (e.code === 'KeyF') {
      this.cb.onRequestToggleChecklist?.();
    } else if (e.code === 'KeyH') {
      this.cb.onRequestToggleHud?.();
    }
  }

  public triggerQuickInteract() {
    this.tryQuickInteract();
  }

  public setTouchMove(x: number, y: number) {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  public touchLook(dx: number, dy: number) {
    const save = this.getSave();
    const userSens = Math.max(0.35, Math.min(2.2, save.mouseSensitivity ?? 1.0));
    const ySign = save.invertY ? -1 : 1;
    this.camYaw -= dx * 0.006 * userSens;
    this.camPitch = Math.max(-1.18, Math.min(0.95, this.camPitch - dy * 0.0055 * userSens * ySign));
  }

  public setTouchAction(down: boolean, isClick = false) {
    this.pointerDownLeft = down;
    if (isClick && this.phase === 'playing') {
      this.performToolAction(0.11, true);
    }
  }

  public emptyRecycleBin(type: 'plastic' | 'organic') {
    const count = type === 'plastic' ? this.basket.plastic : this.basket.organic;
    if (count <= 0) return;
    if (type === 'plastic') this.basket.plastic = 0;
    else this.basket.organic = 0;
    const bonusCoins = count * (type === 'plastic' ? 3 : 2);
    const bonusXp = count * 4;
    this.audio.playCoin();
    const label = type === 'plastic' ? `Plastik ayrıştırıldı (+${bonusCoins} Coin)` : `Organik ayrıştırıldı (+${bonusCoins} Coin)`;
    this.showToast(label);
    this.cb.onRecycleBonus?.(bonusCoins, bonusXp, label);
    this.pushHud(true);
  }

  public syncStaffRigs() {
    const hired = new Set(this.getSave().hiredStaff);
    for (const [id, rec] of this.staffRigs.entries()) {
      if (!hired.has(id)) {
        this.scene.remove(rec.rig.root);
        this.staffRigs.delete(id);
      }
    }
    STAFF_CATALOG.forEach((member, idx) => {
      if (!hired.has(member.id) || this.staffRigs.has(member.id)) return;
      const rig = createPlayerAvatar(member.color, this.shadowTex);
      const tag = createNameSprite(member.name.split(' ')[0], member.color);
      tag.position.set(0, 2.15, 0);
      tag.renderOrder = 18;
      rig.root.add(tag);
      rig.setTool(member.zone === 'surface' ? 'skimmer' : member.zone === 'floor' ? 'brush' : 'pressure');
      this.scene.add(rig.root);
      this.staffRigs.set(member.id, { rig, angle: idx * 2.1, speed: 0.35 + idx * 0.08 });
    });
  }

  public captureCanvasSnapshot(): string {
    try {
      this.renderer.render(this.scene, this.camera);
      const src = this.renderer.domElement;
      const tmp = document.createElement('canvas');
      tmp.width = 320;
      tmp.height = 180;
      const ctx = tmp.getContext('2d');
      if (!ctx) return '';
      ctx.drawImage(src, 0, 0, tmp.width, tmp.height);
      return tmp.toDataURL('image/jpeg', 0.62);
    } catch {
      return '';
    }
  }

  private tryQuickInteract() {
    const distPump = Math.hypot(this.playerPos.x - this.pumpWorldPos.x, this.playerPos.z - this.pumpWorldPos.z);
    if (distPump < 3.8 && MAPS[this.pool.mapId].jobKind === 'pool') {
      this.cb.onRequestTogglePumpPanel?.();
      return;
    }
    const distRecycle = Math.hypot(this.playerPos.x - this.recycleWorldPos.x, this.playerPos.z - this.recycleWorldPos.z);
    if (distRecycle < 3.8) {
      this.cb.onRequestToggleRecyclePanel?.();
      return;
    }
    // E picks the closest eligible item so crowded spots behave predictably.
    let nearest: { id: string; kind: 'lost' | 'debris'; distance: number } | null = null;
    for (const li of this.pool.lostItems) {
      if (li.found) continue;
      const distance = Math.hypot(this.playerPos.x - li.x, this.playerPos.z - li.z);
      if (distance <= 2.8 && (!nearest || distance < nearest.distance)) {
        nearest = { id: li.id, kind: 'lost', distance };
      }
    }
    for (const d of this.pool.debris) {
      if (d.collected) continue;
      const distance = Math.hypot(this.playerPos.x - d.x, this.playerPos.z - d.z);
      if (distance <= 2.6 && (!nearest || distance < nearest.distance)) {
        nearest = { id: d.id, kind: 'debris', distance };
      }
    }
    if (nearest?.kind === 'lost') this.collectLostItem(nearest.id);
    else if (nearest) this.collectDebris(nearest.id);
  }

  private updatePointerNdc(e: PointerEvent) {
    // STRICTLY lock raycasting to center crosshair in first-person mode so mouse NEVER diverges from crosshair!
    if (this.cameraMode === 'first' || this.pointerLocked) {
      this.pointerNdc.set(0, 0);
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private handlePointerDown(e: PointerEvent) {
    if (this.phase !== 'playing') return;
    this.updatePointerNdc(e);
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (e.button === 2 || e.button === 1) {
      this.draggingOrbit = true;
    } else if (e.button === 0) {
      if (this.cameraMode === 'first' && !this.pointerLocked) {
        this.requestFirstPersonLock();
      }
      this.pointerDownLeft = true;
      this.performToolAction(0.11, true);
    }
  }

  private handlePointerMove(e: PointerEvent) {
    this.updatePointerNdc(e);
    if (this.phase !== 'playing') return;

    const save = this.getSave();
    const userSens = Math.max(0.35, Math.min(2.2, save.mouseSensitivity ?? 1.0));
    const ySign = save.invertY ? -1 : 1;

    if (this.pointerLocked) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      if (this.ignoreNextLockedMove) {
        this.ignoreNextLockedMove = false;
        return;
      }
      this.camYaw -= dx * 0.0024 * userSens;
      this.camPitch = Math.max(-1.25, Math.min(1.05, this.camPitch - dy * 0.0022 * userSens * ySign));
      this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.018, -1, 1);
      this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.018, -1, 1);
      this.motionBlurAmount = Math.min(1, this.motionBlurAmount + Math.hypot(dx, dy) * 0.014);
      return;
    }

    if (this.cameraMode === 'first') {
      if (!this.draggingOrbit && e.target !== this.renderer.domElement) {
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        return;
      }
      // Seamless iframe/unlocked FPS look fallback: dragging OR moving over canvas rotates camera & crosshair together
      const dx = this.draggingOrbit ? e.clientX - this.lastPointerX : (e.movementX || 0);
      const dy = this.draggingOrbit ? e.clientY - this.lastPointerY : (e.movementY || 0);
      if (this.draggingOrbit || Math.abs(dx) + Math.abs(dy) > 0) {
        const sens = (this.draggingOrbit ? 0.0056 : 0.0022) * userSens;
        this.camYaw -= dx * sens;
        this.camPitch = Math.max(-1.22, Math.min(1.05, this.camPitch - dy * sens * ySign));
        this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.02, -1, 1);
        this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.02, -1, 1);
        this.motionBlurAmount = Math.min(1, this.motionBlurAmount + Math.hypot(dx, dy) * 0.012);
      }
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }

    if (this.draggingOrbit) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.camYaw -= dx * 0.0065;
      this.camPitch = Math.max(0.22, Math.min(1.22, this.camPitch + dy * 0.0055));
      this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.025, -1, 1);
      this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.025, -1, 1);
      this.motionBlurAmount = Math.min(1, this.motionBlurAmount + Math.hypot(dx, dy) * 0.015);
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  }

  private handlePointerUp(e: PointerEvent) {
    if (e.button === 2 || e.button === 1) this.draggingOrbit = false;
    if (e.button === 0) this.pointerDownLeft = false;
  }

  private handleWheel(e: WheelEvent) {
    if (this.phase !== 'playing') return;
    if (this.cameraMode === 'third') {
      this.camDist = Math.max(6.5, Math.min(30, this.camDist + e.deltaY * 0.01));
    }
  }

  public requestFirstPersonLock() {
    if (this.cameraMode !== 'first' || this.phase !== 'playing') return;
    try {
      const request = this.renderer.domElement.requestPointerLock?.();
      if (request && typeof request.catch === 'function') {
        void request.catch(() => {
          this.pointerLocked = false;
          this.pushHud(true);
        });
      }
    } catch {
      // gracefully ignore in restricted iframes
    }
  }

  private collectDebris(id: string) {
    const item = this.pool.debris.find((d) => d.id === id);
    if (!item || item.collected) return;
    if (this.basket.plastic + this.basket.organic >= this.basket.max) {
      this.showToast('Sepet dolu! Geri dönüşüm kutusuna [E] gidip boşaltın.');
      return;
    }
    item.collected = true;
    if (isPlasticDebris(item.kind)) this.basket.plastic += 1;
    else this.basket.organic += 1;
    if (this.basket.plastic + this.basket.organic === this.basket.max) {
      this.showToast('Sepet doldu! Yeşil/mavi geri dönüşüm kutusuna [E] boşaltıp bahşiş al!');
    }
    const mesh = this.debrisMeshes.get(id);
    if (mesh) {
      for (let i = 0; i < 7; i++) {
        this.spawnParticle(
          mesh.position.x,
          mesh.position.y + 0.1,
          mesh.position.z,
          (Math.random() - 0.5) * 2.4,
          1.4 + Math.random() * 1.4,
          (Math.random() - 0.5) * 2.4,
          0xbae6fd,
          0.9,
          0.42,
        );
      }
      this.worldGroup.remove(mesh);
      this.debrisMeshes.delete(id);
    }
    this.audio.playScoop();
    this.cb.onGainReward(1, 0, 3, 0, 1);
    this.cb.onNetworkSend({ type: 'debris:collect', id });
    this.pushHud(true);
  }

  private collectLostItem(id: string) {
    const item = this.pool.lostItems.find((l) => l.id === id);
    if (!item || item.found) return;
    item.found = true;
    const mesh = this.lostMeshes.get(id);
    if (mesh) {
      for (let i = 0; i < 16; i++) {
        this.spawnParticle(
          mesh.position.x,
          mesh.position.y + 0.15,
          mesh.position.z,
          (Math.random() - 0.5) * 3.8,
          2.2 + Math.random() * 2.4,
          (Math.random() - 0.5) * 3.8,
          item.rarity === 'Epik' ? 0x38bdf8 : 0xfacc15,
          1.15,
          0.7,
        );
      }
      this.worldGroup.remove(mesh);
      this.lostMeshes.delete(id);
    }
    this.cameraShake = 0.25;
    this.audio.playDiscovery();
    this.cb.onCollectLostItem({
      id: item.id,
      kind: item.kind,
      name: item.name,
      rarity: item.rarity,
      valueCoins: item.valueCoins,
      valueGems: item.valueGems,
    });
    this.cb.onNetworkSend({ type: 'lost:collect', id });
    this.showToast(`Kayıp eşya bulundu: ${item.name} (+${item.valueCoins} Coin)`);
    this.pushHud(true);
  }

  private getReachDist(worldPt: THREE.Vector3): number {
    return Math.hypot(worldPt.x - this.playerPos.x, worldPt.z - this.playerPos.z);
  }

  private inspectAimSurface() {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const maxReach = TOOLS[this.activeTool]?.maxReach ?? 4.0;
    this.aimOutOfRange = false;
    this.aimTargetKind = null;

    // Check pump station aim for contextual [E] hint
    const pumpDist = Math.hypot(this.playerPos.x - this.pumpWorldPos.x, this.playerPos.z - this.pumpWorldPos.z);
    if (pumpDist < 3.8) {
      this.aimTargetKind = 'pump';
    }

    // Check discrete collectible targets under crosshair for crisp hover cue
    const lostGroups = Array.from(this.lostMeshes.values());
    if (lostGroups.length > 0) {
      const lostHits = this.raycaster.intersectObjects(lostGroups, true);
      if (lostHits.length > 0) {
        const d = this.getReachDist(lostHits[0].point);
        if (d <= maxReach) {
          this.aimTargetKind = 'lost';
          this.aimOutOfRange = false;
        } else {
          this.aimTargetKind = 'lost';
          this.aimOutOfRange = true;
        }
      }
    }
    if (!this.aimTargetKind || this.aimTargetKind === 'pump') {
      const debrisGroups = Array.from(this.debrisMeshes.values());
      if (debrisGroups.length > 0) {
        const debHits = this.raycaster.intersectObjects(debrisGroups, true);
        if (debHits.length > 0) {
          let obj: THREE.Object3D | null = debHits[0].object;
          while (obj && !obj.userData.debrisId) obj = obj.parent;
          const item = this.pool.debris.find((x) => x.id === String(obj?.userData.debrisId || ''));
          if (item) {
            this.aimTargetKind = item.floating ? 'debris_float' : 'debris_sunk';
            if (this.getReachDist(debHits[0].point) > maxReach) {
              this.aimOutOfRange = true;
            }
          }
        }
      }
    }

    const hits = this.raycaster.intersectObjects(this.cleanTargets, false);
    if (hits.length === 0) {
      this.hasValidAim = false;
      this.aimDirtType = null;
      this.aimDirtAmount = 0;
      return null;
    }
    const hit = hits[0];
    const dist = this.getReachDist(hit.point);
    this.hasValidAim = true;
    this.lastAimWorld.copy(hit.point);
    if (dist > maxReach) {
      this.aimOutOfRange = true;
    }

    if (hit.object.userData.surface === 'asset') {
      const target = this.washableAssets.get(String(hit.object.userData.assetTargetId || ''));
      this.aimDirtAmount = target?.dirtRemaining ?? 0;
      this.aimDirtType = target && target.dirtRemaining > 0.04 ? target.dirtType : null;
    } else if (hit.uv) {
      if (hit.object.userData.surface === 'floor') {
        const gx = Math.min(this.pool.gridW - 1, Math.max(0, Math.round(hit.uv.x * (this.pool.gridW - 1))));
        const gy = Math.min(this.pool.gridH - 1, Math.max(0, Math.round((1 - hit.uv.y) * (this.pool.gridH - 1))));
        const idx = gy * this.pool.gridW + gx;
        const amt = this.pool.floorDirt[idx] ?? 0;
        this.aimDirtAmount = amt;
        this.aimDirtType = amt > 0.04 ? DIRT_TYPES[this.pool.floorType[idx] ?? 0] ?? 'algae' : null;
      } else {
        const gx = Math.min(this.wallColsTotal - 1, Math.max(0, Math.round(hit.uv.x * (this.wallColsTotal - 1))));
        const gy = Math.min(this.pool.wallRows - 1, Math.max(0, Math.round((1 - hit.uv.y) * (this.pool.wallRows - 1))));
        const idx = gy * this.wallColsTotal + gx;
        const amt = this.pool.wallDirt[idx] ?? 0;
        this.aimDirtAmount = amt;
        this.aimDirtType = amt > 0.04 ? DIRT_TYPES[this.pool.wallType[idx] ?? 0] ?? 'algae' : null;
      }
    }
    return hit;
  }

  private performToolAction(dt: number, isClick = false) {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const save = this.getSave();
    const map = MAPS[this.pool.mapId];
    const toolState = save.tools[this.activeTool];
    if (!toolState || !toolState.unlocked) return;
    const maxReach = TOOLS[this.activeTool].maxReach;

    // 1. Check lost treasure items — ONLY on discrete fresh click & within physical reach!
    if (isClick) {
      const lostGroups = Array.from(this.lostMeshes.values());
      if (lostGroups.length > 0) {
        const lostHits = this.raycaster.intersectObjects(lostGroups, true);
        if (lostHits.length > 0) {
          if (this.getReachDist(lostHits[0].point) > maxReach) {
            this.aimOutOfRange = true;
            this.showToast('Çok uzakta! Biraz daha yaklaşın.');
            return;
          }
          let obj: THREE.Object3D | null = lostHits[0].object;
          while (obj && !obj.userData.lostId) obj = obj.parent;
          if (obj?.userData.lostId) {
            this.collectLostItem(String(obj.userData.lostId));
            return;
          }
        }
      }

      // 2. Check debris pickup — strictly ONE item per click, NEVER auto-grab while holding!
      const debrisGroups = Array.from(this.debrisMeshes.values());
      if (debrisGroups.length > 0) {
        const debHits = this.raycaster.intersectObjects(debrisGroups, true);
        if (debHits.length > 0) {
          if (this.getReachDist(debHits[0].point) > maxReach) {
            this.aimOutOfRange = true;
            this.showToast('Çok uzakta! Biraz daha yaklaşın.');
            return;
          }
          let obj: THREE.Object3D | null = debHits[0].object;
          while (obj && !obj.userData.debrisId) obj = obj.parent;
          const debId = String(obj?.userData.debrisId || '');
          const debItem = this.pool.debris.find((d) => d.id === debId && !d.collected);
          if (debItem) {
            if (debItem.floating && this.activeTool !== 'skimmer') {
              this.showToast('Yüzen çöpleri toplamak için [1] Kepçe kullanın.');
              return;
            }
            if (!debItem.floating && this.activeTool !== 'vacuum' && this.activeTool !== 'skimmer') {
              this.showToast('Batık çöpleri çekmek için [4] Vakum kullanın.');
              return;
            }
            if (!debItem.floating && this.activeTool === 'skimmer' && this.pool.water.level > 0.35) {
              this.showToast('Derindeki batık çöpler için [4] Vakum kullanın.');
              return;
            }
            this.collectDebris(debId);
            return;
          }
        }
      }
    }

    // 3. Raycast pool dirt surface & enforce strict physical reach
    const hit = this.inspectAimSurface();
    if (!hit) return;

    if (this.getReachDist(hit.point) > maxReach) {
      this.aimOutOfRange = true;
      if (isClick) {
        this.showToast(`Çok uzakta! (${TOOLS[this.activeTool].name} menzili: ${maxReach.toFixed(1)}m)`);
      }
      return;
    }

    if (this.cameraMode === 'third') {
      const dxAim = hit.point.x - this.playerPos.x;
      const dzAim = hit.point.z - this.playerPos.z;
      if (Math.hypot(dxAim, dzAim) > 0.3) {
        this.playerYaw = Math.atan2(dxAim, dzAim);
      }
    }

    if (this.activeTool === 'skimmer' || this.activeTool === 'robot') {
      if (isClick) this.audio.playToolPulse(this.activeTool);
      return;
    }

    const isFoam = this.activeTool === 'foam';
    const hasChem = this.activeChemical !== 'none' && (save.chemicals[this.activeChemical] ?? 0) > 0;
    const radius = TOOLS[this.activeTool].radius * (1 + (toolState.level - 1) * 0.14);
    // Deliberately balanced cleaning rate so upgrades & foam/chem synergy matter!
    const amount = dt * 0.68;

    let cleanedDelta = 0;
    const surface = hit.object.userData.surface;

    if (surface === 'asset') {
      const target = this.washableAssets.get(String(hit.object.userData.assetTargetId || ''));
      if (target && target.dirtRemaining > 0) {
        const power = computeCleanPower({
          toolId: this.activeTool,
          toolLevel: toolState.level,
          durability: toolState.durability,
          dirtType: target.dirtType,
          chemicalId: this.activeChemical,
          hasChemicalStock: hasChem,
          foamLevel: isFoam ? 0.55 : 0,
          prestige: save.prestige,
        });
        const before = target.dirtRemaining;
        target.dirtRemaining = Math.max(0, before - amount * power * 0.72);
        cleanedDelta = before - target.dirtRemaining;
        target.material.color.copy(target.cleanColor).lerp(target.grimeColor, target.dirtRemaining);
      }
    } else if (surface === 'floor' && hit.uv) {
      const cx = hit.uv.x * (this.pool.gridW - 1);
      const cy = (1 - hit.uv.y) * (this.pool.gridH - 1);
      const res = applySurfaceCleanDelta(
        this.pool.floorDirt,
        this.pool.floorType,
        this.pool.floorFoam,
        this.pool.gridW,
        this.pool.gridH,
        cx,
        cy,
        radius,
        amount,
        isFoam ? 'foam' : 'clean',
        this.activeTool,
        toolState.level,
        toolState.durability,
        this.activeChemical,
        hasChem,
        save.prestige,
      );
      cleanedDelta = res.cleanedDelta;
      for (const c of res.changed) {
        renderDirtOverlayCell(
          this.floorDirtCtx,
          this.pool.floorDirt,
          this.pool.floorType,
          this.pool.floorFoam,
          this.pool.gridW,
          this.pool.gridH,
          this.dirtTexW,
          this.dirtTexH,
          c.idx,
        );
        this.pendingFloorCells.set(c.idx, c);
      }
      if (res.changed.length > 0) this.floorDirtyFlag = true;
    } else if (surface === 'wall' && hit.uv) {
      const cx = hit.uv.x * (this.wallColsTotal - 1);
      const cy = (1 - hit.uv.y) * (this.pool.wallRows - 1);
      const res = applySurfaceCleanDelta(
        this.pool.wallDirt,
        this.pool.wallType,
        null,
        this.wallColsTotal,
        this.pool.wallRows,
        cx,
        cy,
        Math.max(1.25, radius * 0.9),
        amount * 1.15,
        'clean',
        this.activeTool,
        toolState.level,
        toolState.durability,
        this.activeChemical,
        hasChem,
        save.prestige,
      );
      cleanedDelta = res.cleanedDelta;
      for (const c of res.changed) {
        renderDirtOverlayCell(
          this.wallDirtCtx,
          this.pool.wallDirt,
          this.pool.wallType,
          null,
          this.wallColsTotal,
          this.pool.wallRows,
          WALL_TEX_W,
          WALL_TEX_H,
          c.idx,
        );
        this.pendingWallCells.set(c.idx, c);
      }
      if (res.changed.length > 0) this.wallDirtyFlag = true;
    }

    this.audio.playToolPulse(this.activeTool);
    if (this.activeTool === 'chemical' && hasChem && this.activeChemical !== 'none') {
      this.cb.onConsumeChem(this.activeChemical, dt * 6.5);
    }
    const wearReduction = Math.max(0.45, 1 - (toolState.level - 1) * 0.14);
    this.cb.onToolWear(this.activeTool, dt * TOOLS[this.activeTool].wearRate * wearReduction);

    if (cleanedDelta > 0) {
      this.rewardCoinAccum += cleanedDelta * (map.id === 'olympic' ? 0.9 : map.id === 'hotel' ? 0.7 : 0.55);
      this.rewardXpAccum += cleanedDelta * 1.45;
      this.rewardCellsAccum += cleanedDelta;
      if (this.rewardCoinAccum >= 1) {
        const pay = Math.floor(this.rewardCoinAccum);
        const xp = Math.floor(this.rewardXpAccum);
        const cells = Math.round(this.rewardCellsAccum);
        this.rewardCoinAccum -= pay;
        this.rewardXpAccum -= xp;
        this.rewardCellsAccum = 0;
        this.cb.onGainReward(pay, 0, xp, cells, 0);
      }
    }

    const pColor = isFoam
      ? 0xf8fafc
      : this.activeTool === 'chemical'
      ? 0x34d399
      : this.activeTool === 'pressure'
      ? 0xe0f2fe
      : 0x86efac;
    const burst = this.isSoftwareGl ? 1 : 3;
    for (let i = 0; i < burst; i++) {
      this.spawnParticle(
        hit.point.x,
        hit.point.y + 0.08,
        hit.point.z,
        (Math.random() - 0.5) * 2.8,
        1.15 + Math.random() * 2.1,
        (Math.random() - 0.5) * 2.8,
        pColor,
        isFoam ? 1.4 : 0.85,
        0.38 + Math.random() * 0.22,
      );
    }
  }

  private updatePlayerMovement(dt: number): number {
    // Allow smooth keyboard look turning (Q/E or fallback when not pressing interact)
    if (this.keys.has('KeyQ')) {
      this.camYaw += 1.9 * dt;
      this.motionBlurAmount = Math.min(1, this.motionBlurAmount + dt * 1.4);
    }

    let f = this.touchMoveY;
    let r = this.touchMoveX;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) r += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) r -= 1;

    if (Math.abs(f) < 0.04 && Math.abs(r) < 0.04) return 0;

    _v1.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    _v2.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    _v3.set(0, 0, 0).addScaledVector(_v1, f).addScaledVector(_v2, r).normalize();

    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1.6 : 1;
    const speed = 5.4 * sprint;
    this.playerPos.x += _v3.x * speed * dt;
    this.playerPos.z += _v3.z * speed * dt;

    if (sprint > 1) {
      this.motionBlurAmount = Math.min(1, this.motionBlurAmount + dt * 1.6);
    }

    const map = MAPS[this.pool.mapId];
    const maxX = map.width / 2 + 9.4;
    const maxZ = map.length / 2 + 9.4;
    this.playerPos.x = Math.max(-maxX, Math.min(maxX, this.playerPos.x));
    this.playerPos.z = Math.max(-maxZ, Math.min(maxZ, this.playerPos.z));

    const insidePool =
      Math.abs(this.playerPos.x) < map.width / 2 - 0.35 &&
      Math.abs(this.playerPos.z) < map.length / 2 - 0.35;
    const targetY = insidePool ? -map.depth + 0.02 + Math.max(0, (this.pool.water.level - 0.52) * map.depth) : 0;
    this.playerPos.y = THREE.MathUtils.damp(this.playerPos.y, targetY, 9, dt);

    if (this.cameraMode === 'first') {
      this.playerYaw = this.camYaw + Math.PI;
    } else if (!this.pointerDownLeft) {
      const targetYaw = Math.atan2(_v3.x, _v3.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * Math.min(1, dt * 12);
    }

    return sprint;
  }

  private updateAutonomousSystems(dt: number) {
    const map = MAPS[this.pool.mapId];
    const now = performance.now();

    const stats = this.getPoolStats();
    const isPool = map.jobKind === 'pool';
    if (isPool && (this.pool.water.draining || this.pool.water.filling || Math.random() < dt * 2)) {
      this.pool.water = stepWaterSimulation(this.pool.water, stats.surfacePct, stats.debrisPct, dt);
      this.updateWaterVisual();
    }

    // Dynamic story countdown timer
    if (this.storyTimeLeft !== null && this.storyTimeLeft > 0) {
      this.storyTimeLeft = Math.max(0, this.storyTimeLeft - dt);
    }

    // Storm wind pushes floating debris gently downwind (strictly clamped clear of walls)
    if (this.pool.weather === 'storm' && isPool) {
      const maxX = Math.max(1.5, map.width * 0.5 - 1.45);
      const maxZ = Math.max(1.5, map.length * 0.5 - 1.45);
      for (const d of this.pool.debris) {
        if (d.collected) continue;
        d.x = Math.max(-maxX, Math.min(maxX, d.x + 0.55 * dt));
        d.z = Math.max(-maxZ, Math.min(maxZ, d.z + 0.25 * dt));
        const mesh = this.debrisMeshes.get(d.id);
        if (mesh) {
          mesh.position.x = d.x;
          mesh.position.z = d.z;
        }
      }
      this.stormSpawnTimer += dt;
      if (this.stormSpawnTimer >= 8 && this.pool.debris.length < map.debrisCount + 35) {
        this.stormSpawnTimer = 0;
        const leafId = `d_storm_${Date.now()}_${Math.floor(Math.random() * 999)}`;
        const nd = {
          id: leafId,
          kind: (Math.random() < 0.7 ? 'leaf' : 'twig') as 'leaf' | 'twig',
          x: -maxX * 0.8 + Math.random() * maxX * 1.1,
          z: -maxZ * 0.8 + Math.random() * maxZ * 1.4,
          floating: true,
          rot: Math.random() * Math.PI * 2,
          collected: false,
          scale: 0.85 + Math.random() * 0.35,
        };
        this.pool.debris.push(nd);
        const g = createDebrisMesh(nd);
        g.userData = { debrisId: nd.id };
        g.position.set(nd.x, this.getWaterSurfaceY(), nd.z);
        this.worldGroup.add(g);
        this.debrisMeshes.set(nd.id, g);
        this.showToast('Fırtına rüzgârı yeni yaprak sürükledi!');
      }
    }

    // Animate visible 3D hired AI crew patrolling around the deck
    const rx = map.width * 0.5 + 1.85;
    const rz = map.length * 0.5 + 1.85;
    for (const rec of this.staffRigs.values()) {
      rec.angle += rec.speed * dt;
      const sx = Math.cos(rec.angle) * rx;
      const sz = Math.sin(rec.angle) * rz;
      const nx = Math.cos(rec.angle + 0.05) * rx;
      const nz = Math.sin(rec.angle + 0.05) * rz;
      rec.rig.root.position.set(sx, 0, sz);
      rec.rig.root.rotation.y = Math.atan2(nx - sx, nz - sz);
      rec.rig.setWalking(0.75, this.elapsed, true);
    }

    if (this.pool.robotActive && this.robotMesh) {
      this.robotMesh.visible = true;
      const halfW = map.width / 2 - 0.9;
      const halfL = map.length / 2 - 0.9;
      this.pool.robotX += this.robotDir.x * 2.2 * dt;
      this.pool.robotZ += this.robotDir.y * 2.2 * dt;
      if (this.pool.robotX < -halfW || this.pool.robotX > halfW) {
        this.robotDir.x *= -1;
        this.pool.robotX = THREE.MathUtils.clamp(this.pool.robotX, -halfW, halfW);
      }
      if (this.pool.robotZ < -halfL || this.pool.robotZ > halfL) {
        this.robotDir.y *= -1;
        this.pool.robotZ = THREE.MathUtils.clamp(this.pool.robotZ, -halfL, halfL);
      }
      this.robotMesh.position.set(this.pool.robotX, -map.depth + 0.02, this.pool.robotZ);
      this.robotMesh.rotation.y = Math.atan2(this.robotDir.x, this.robotDir.y);

      if (now - this.lastRobotStep > 350) {
        this.lastRobotStep = now;
        const gx = ((this.pool.robotX + map.width / 2) / map.width) * (this.pool.gridW - 1);
        const gz = ((this.pool.robotZ + map.length / 2) / map.length) * (this.pool.gridH - 1);
        const res = applySurfaceCleanDelta(
          this.pool.floorDirt,
          this.pool.floorType,
          this.pool.floorFoam,
          this.pool.gridW,
          this.pool.gridH,
          gx,
          gz,
          2.0,
          0.25,
          'clean',
          'robot',
          this.getSave().tools.robot?.level ?? 1,
          100,
          'none',
          false,
          this.getSave().prestige,
        );
        for (const c of res.changed) {
          renderDirtOverlayCell(
            this.floorDirtCtx,
            this.pool.floorDirt,
            this.pool.floorType,
            this.pool.floorFoam,
            this.pool.gridW,
            this.pool.gridH,
            this.dirtTexW,
            this.dirtTexH,
            c.idx,
          );
          this.pendingFloorCells.set(c.idx, c);
        }
        if (res.changed.length > 0) this.floorDirtyFlag = true;
      }
    }

    const staffCount = this.getSave().hiredStaff.length;
    if (staffCount > 0 && now - this.lastStaffStep > 1600) {
      this.lastStaffStep = now;
      const dirtyIndices: number[] = [];
      for (let i = 0; i < this.pool.floorDirt.length; i++) {
        if (this.pool.floorDirt[i] > 0.12) dirtyIndices.push(i);
      }
      if (dirtyIndices.length > 0) {
        const pick = dirtyIndices[Math.floor(Math.random() * dirtyIndices.length)];
        const gx = pick % this.pool.gridW;
        const gy = Math.floor(pick / this.pool.gridW);
        const res = applySurfaceCleanDelta(
          this.pool.floorDirt,
          this.pool.floorType,
          this.pool.floorFoam,
          this.pool.gridW,
          this.pool.gridH,
          gx,
          gy,
          1.4 + staffCount * 0.35,
          0.2 * staffCount,
          'clean',
          'brush',
          1,
          100,
          'none',
          false,
          this.getSave().prestige,
        );
        for (const c of res.changed) {
          renderDirtOverlayCell(
            this.floorDirtCtx,
            this.pool.floorDirt,
            this.pool.floorType,
            this.pool.floorFoam,
            this.pool.gridW,
            this.pool.gridH,
            this.dirtTexW,
            this.dirtTexH,
            c.idx,
          );
          this.pendingFloorCells.set(c.idx, c);
        }
        if (res.changed.length > 0) this.floorDirtyFlag = true;
      }
    }
  }

  private checkCanAffordUpgrade(): boolean {
    const save = this.getSave();
    for (const id of TOOL_ORDER) {
      const st = save.tools[id];
      if (!st) continue;
      if (st.unlocked && st.level < MAX_TOOL_LEVEL) {
        if (save.coins >= getUpgradeCost(id, st.level)) return true;
      }
    }
    return false;
  }

  private pushHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 120) return;
    this.lastHudPush = now;

    const map = MAPS[this.pool.mapId];
    const stats = this.getPoolStats();
    const nearPump =
      map.jobKind === 'pool' &&
      Math.hypot(this.playerPos.x - this.pumpWorldPos.x, this.playerPos.z - this.pumpWorldPos.z) < 3.8;
    const nearRecycle =
      Math.hypot(this.playerPos.x - this.recycleWorldPos.x, this.playerPos.z - this.recycleWorldPos.z) < 3.8;

    this.cb.onHudUpdate({
      cleanStats: stats,
      water: { ...this.pool.water },
      activeTool: this.activeTool,
      activeChemical: this.activeChemical,
      cameraMode: this.cameraMode,
      weather: this.pool.weather,
      atmosphere: this.atmosphere,
      mapId: this.pool.mapId,
      jobKind: map.jobKind,
      roomId: this.roomId,
      connected: this.connected,
      remotePlayers: Array.from(this.remoteRigs.values()).map((r) => r.data),
      nearPump,
      nearRecycle,
      basket: { ...this.basket },
      robotActive: this.pool.robotActive,
      toast: this.toastMsg,
      playerPos: { x: Math.round(this.playerPos.x * 10) / 10, z: Math.round(this.playerPos.z * 10) / 10 },
      restoration: { ...this.pool.restoration },
      pointerLocked: this.pointerLocked,
      motionBlurAmount: Math.round(this.motionBlurAmount * 100) / 100,
      aimDirtType: this.aimDirtType,
      aimDirtAmount: Math.round(this.aimDirtAmount * 100) / 100,
      aimOutOfRange: this.aimOutOfRange,
      aimTargetKind: this.aimTargetKind,
      canAffordUpgrade: this.checkCanAffordUpgrade(),
      activeStoryTitle: this.activeStoryTitle,
      storyTimeLeft: this.storyTimeLeft !== null ? Math.ceil(this.storyTimeLeft) : null,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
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

  private tick() {
    if (this.disposed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsed += dt;

    // Update GLSL shader clocks (sky clouds, SSR waves, caustics scroll!)
    this.skyMat.uniforms.uTime.value = this.elapsed;
    this.waterShaderMat.uniforms.uTime.value = this.elapsed;
    this.causticsTex.offset.x = (this.elapsed * 0.035) % 1;
    this.causticsTex.offset.y = (this.elapsed * 0.022) % 1;

    // Decay motion blur & weapon sway cleanly
    this.motionBlurAmount = Math.max(0, this.motionBlurAmount - dt * 2.8);
    this.swayX = THREE.MathUtils.damp(this.swayX, 0, 8, dt);
    this.swayY = THREE.MathUtils.damp(this.swayY, 0, 8, dt);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastMsg = null;
        this.pushHud(true);
      }
    }

    const waterY = this.getWaterSurfaceY();
    const map = MAPS[this.pool.mapId];

    // Animate bobbing dense debris & gleaming lost items
    for (const d of this.pool.debris) {
      if (d.collected) continue;
      const mesh = this.debrisMeshes.get(d.id);
      if (!mesh) continue;
      if (d.floating && this.pool.water.level > 0.08) {
        mesh.position.y = waterY + 0.025 + Math.sin(this.elapsed * 2.1 + d.rot) * 0.022;
        mesh.rotation.y = d.rot + Math.sin(this.elapsed * 0.55 + d.x) * 0.16;
      } else {
        mesh.position.y = -map.depth + 0.06;
      }
    }
    for (const li of this.pool.lostItems) {
      if (li.found) continue;
      const mesh = this.lostMeshes.get(li.id);
      if (!mesh) continue;
      mesh.rotation.y = this.elapsed * 1.65;
      mesh.position.y = -map.depth + 0.12 + Math.sin(this.elapsed * 2.6 + li.x) * 0.032;
    }

    // Pump rig live feedback
    if (this.pumpBeaconMesh) {
      this.pumpBeaconMesh.position.y = 2.3 + Math.sin(this.elapsed * 3.0) * 0.22;
      this.pumpBeaconMesh.rotation.y += dt * 1.4;
    }
    if (this.recycleBeaconMesh) {
      const hasTrash = this.basket.plastic + this.basket.organic > 0;
      this.recycleBeaconMesh.visible = hasTrash;
      this.recycleBeaconMesh.position.y = 2.05 + Math.sin(this.elapsed * 3.6) * 0.18;
      this.recycleBeaconMesh.rotation.y += dt * 2.0;
    }
    if (this.pumpRig) {
      this.pumpRig.gaugeNeedle.rotation.z = -(this.pool.water.filterHealth / 100) * 1.6 + 0.8;
      this.pumpRig.statusLight.color.setHex(this.pool.water.pumpHealth > 40 ? 0x10b981 : 0xef4444);
      this.pumpRig.statusLight.emissive.setHex(this.pool.water.pumpHealth > 40 ? 0x10b981 : 0xef4444);
      if (this.pool.water.draining || this.pool.water.filling) {
        this.pumpRig.valveWheel.rotation.z += dt * 3.5;
      }
    }

    // Rain streaks & expanding splash ripples on water surface
    if (this.rainLines?.visible && this.rainPositions) {
      for (let i = 0; i < this.rainPositions.length; i += 6) {
        this.rainPositions[i + 1] -= 21 * dt;
        this.rainPositions[i + 4] -= 21 * dt;
        if (this.rainPositions[i + 1] < 0) {
          this.rainPositions[i + 1] = 19;
          this.rainPositions[i + 4] = 17.65;
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;

      if (this.pool.water.level > 0.08) {
        for (const r of this.ripples) {
          if (!r.active && Math.random() < dt * 4) {
            r.active = true;
            r.age = 0;
            r.mesh.visible = true;
            r.mesh.position.set(
              (Math.random() - 0.5) * (map.width - 1),
              waterY + 0.02,
              (Math.random() - 0.5) * (map.length - 1),
            );
          }
          if (r.active) {
            r.age += dt;
            const k = r.age / r.maxAge;
            if (k >= 1) {
              r.active = false;
              r.mesh.visible = false;
            } else {
              r.mesh.scale.setScalar(0.5 + k * 2.8);
              (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.55;
            }
          }
        }
      }
    } else {
      for (const r of this.ripples) {
        if (r.active) {
          r.active = false;
          r.mesh.visible = false;
        }
      }
    }

    // Floating sunlight dust motes
    if (this.dustPoints?.visible) {
      this.dustPoints.rotation.y += dt * 0.018;
      this.dustPoints.position.y = Math.sin(this.elapsed * 0.5) * 0.25;
    }

    // Camera & Simulation per Phase
    if (this.phase === 'title') {
      const r = map.width * 1.15 + 4.8;
      const a = this.elapsed * 0.14 + 0.55;
      this.camera.position.set(Math.cos(a) * r, 7.6 + Math.sin(this.elapsed * 0.3) * 0.45, Math.sin(a) * (r * 0.85) + 1.5);
      this.camera.lookAt(0, -0.8, -1.2);
      this.playerRig.setWalking(0, this.elapsed, false);
    } else if (this.phase === 'playing') {
      const moveRatio = this.updatePlayerMovement(dt);
      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw;
      const crouching = this.pointerDownLeft && (this.activeTool === 'sponge' || this.activeTool === 'brush') && this.camPitch < -0.5;
      this.playerRig.setWalking(moveRatio > 0 ? moveRatio : 0, this.elapsed, this.pointerDownLeft, crouching);

      if (this.pointerDownLeft) {
        this.performToolAction(dt, false);
      } else {
        this.inspectAimSurface();
      }

      // Update camera position, cursor lock & subtle stride head-bob + FOV sprint kick
      this.renderer.domElement.style.cursor =
        this.cameraMode === 'first' ? (this.pointerLocked ? 'none' : 'crosshair') : 'default';

      const targetFov = moveRatio > 1.2 ? 68 : 64;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }

      if (this.cameraMode === 'first') {
        const headBobY = moveRatio > 0.05 ? Math.abs(Math.sin(this.elapsed * (moveRatio > 1.2 ? 12.5 : 8.8))) * 0.055 * Math.min(1.3, moveRatio) : Math.sin(this.elapsed * 1.9) * 0.008;
        const eyeX = this.playerPos.x;
        const eyeY = this.playerPos.y + 1.66 + headBobY;
        const eyeZ = this.playerPos.z;
        this.camera.position.set(eyeX, eyeY, eyeZ);

        if (this.cameraShake > 0.005) {
          const s = this.cameraShake * this.cameraShake * 0.22;
          this.camera.position.x += (Math.random() - 0.5) * s;
          this.camera.position.y += (Math.random() - 0.5) * s;
          this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
        }

        _euler.order = 'YXZ';
        _euler.set(this.camPitch, this.camYaw, 0);
        this.camera.quaternion.setFromEuler(_euler);

        // Animate expressive two-handed first-person viewmodel
        this.fpRig.root.visible = true;
        this.playerRig.root.visible = false;
        this.fpRig.update(this.elapsed, moveRatio, this.pointerDownLeft, this.swayX, this.swayY);
      } else {
        this.fpRig.root.visible = false;
        this.playerRig.root.visible = true;
        const horiz = Math.cos(this.camPitch) * this.camDist;
        const vert = Math.sin(this.camPitch) * this.camDist;
        _v1.set(
          this.playerPos.x + Math.sin(this.camYaw) * horiz,
          Math.max(1.2, this.playerPos.y + vert + 1.4),
          this.playerPos.z + Math.cos(this.camYaw) * horiz,
        );
        _v2.set(this.playerPos.x * 0.55, -0.35, this.playerPos.z * 0.55);

        this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, _v1.x, 7.5, dt);
        this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, _v1.y, 7.5, dt);
        this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, _v1.z, 7.5, dt);
        this.camCurrentLook.x = THREE.MathUtils.damp(this.camCurrentLook.x, _v2.x, 9, dt);
        this.camCurrentLook.y = THREE.MathUtils.damp(this.camCurrentLook.y, _v2.y, 9, dt);
        this.camCurrentLook.z = THREE.MathUtils.damp(this.camCurrentLook.z, _v2.z, 9, dt);

        this.camera.position.copy(this.camCurrentPos);
        if (this.cameraShake > 0.005) {
          const s = this.cameraShake * this.cameraShake * 0.4;
          this.camera.position.x += (Math.random() - 0.5) * s;
          this.camera.position.y += (Math.random() - 0.5) * s;
          this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
        }
        this.camera.lookAt(this.camCurrentLook);
      }

      // Show tool stream beam & target ring
      if (this.hasValidAim && this.showcaseMode === 'none') {
        const lvl = this.getSave().tools[this.activeTool]?.level ?? 1;
        const ringRad = Math.max(0.35, TOOLS[this.activeTool].radius * (1 + (lvl - 1) * 0.14) * 0.28);
        this.cursorRing.scale.setScalar(ringRad);
        this.cursorRing.position.set(this.lastAimWorld.x, this.lastAimWorld.y + 0.04, this.lastAimWorld.z);
        (this.cursorRing.material as THREE.MeshBasicMaterial).color.setHex(
          this.aimOutOfRange
            ? 0xef4444
            : this.activeTool === 'foam'
            ? 0xf8fafc
            : this.activeTool === 'chemical'
            ? 0xa855f7
            : this.activeTool === 'brush'
            ? 0x10b981
            : this.activeTool === 'vacuum'
            ? 0xf97316
            : 0x38bdf8,
        );
        this.cursorRing.visible = true;

        if (!this.aimOutOfRange && this.pointerDownLeft && (this.activeTool === 'pressure' || this.activeTool === 'foam' || this.activeTool === 'chemical')) {
          if (this.cameraMode === 'first') {
            this.fpRig.getMuzzleWorldPos(_v1);
          } else {
            _v1.set(
              this.playerPos.x + Math.sin(this.playerYaw) * 0.45,
              this.playerPos.y + 1.05,
              this.playerPos.z + Math.cos(this.playerYaw) * 0.45,
            );
          }
          _v2.copy(this.lastAimWorld);
          const dist = Math.max(0.1, _v1.distanceTo(_v2));
          this.streamBeam.scale.set(1, dist, 1);
          this.streamBeam.position.copy(_v1).lerp(_v2, 0.5);
          _v3.subVectors(_v2, _v1).normalize();
          _quat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v3);
          this.streamBeam.quaternion.copy(_quat);
          (this.streamBeam.material as THREE.MeshBasicMaterial).color.setHex(
            this.activeTool === 'foam' ? 0xf8fafc : this.activeTool === 'chemical' ? 0x34d399 : 0xe0f2fe,
          );
          this.streamBeam.visible = true;
        } else {
          this.streamBeam.visible = false;
        }
      } else {
        this.cursorRing.visible = false;
        this.streamBeam.visible = false;
      }

      this.updateAutonomousSystems(dt);

      if (this.floorDirtyFlag) {
        this.floorDirtTex.needsUpdate = true;
        this.floorDirtyFlag = false;
      }
      if (this.wallDirtyFlag) {
        this.wallDirtTex.needsUpdate = true;
        this.wallDirtyFlag = false;
      }

      const now = performance.now();
      if (now - this.lastDeltaEmit > 140) {
        this.lastDeltaEmit = now;
        if (this.pendingFloorCells.size > 0) {
          this.cb.onNetworkSend({
            type: 'clean:floor',
            cells: Array.from(this.pendingFloorCells.values()),
          });
          this.pendingFloorCells.clear();
        }
        if (this.pendingWallCells.size > 0) {
          this.cb.onNetworkSend({
            type: 'clean:wall',
            cells: Array.from(this.pendingWallCells.values()),
          });
          this.pendingWallCells.clear();
        }
      }

      if (now - this.lastMoveEmit > 100) {
        this.lastMoveEmit = now;
        this.cb.onNetworkMove({
          x: Math.round(this.playerPos.x * 100) / 100,
          y: Math.round(this.playerPos.y * 100) / 100,
          z: Math.round(this.playerPos.z * 100) / 100,
          yaw: Math.round(this.playerYaw * 100) / 100,
          tool: this.activeTool,
          active: this.pointerDownLeft,
          aimX: this.lastAimWorld.x,
          aimY: this.lastAimWorld.y,
          aimZ: this.lastAimWorld.z,
        });
      }

      this.pushHud(false);
    } else if (this.phase === 'gameover') {
      const r = map.width * 1.05 + 4;
      const a = this.elapsed * 0.22 + 0.7;
      this.camera.position.set(Math.cos(a) * r, 7.2, Math.sin(a) * (r * 0.85));
      this.camera.lookAt(0, -0.7, 0);
    }

    // Remote multiplayer avatars
    for (const rec of this.remoteRigs.values()) {
      const p = rec.data;
      const cur = rec.rig.root.position;
      const moved = Math.hypot(p.x - cur.x, p.z - cur.z);
      cur.x = THREE.MathUtils.damp(cur.x, p.x, 10, dt);
      cur.y = THREE.MathUtils.damp(cur.y, p.y, 10, dt);
      cur.z = THREE.MathUtils.damp(cur.z, p.z, 10, dt);
      rec.rig.root.rotation.y = p.yaw;
      rec.rig.setWalking(moved > 0.02 ? 1 : 0, this.elapsed, p.active);
    }

    // Pooled instanced spray/foam particles
    let dirtyP = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const slot = this.particles[i];
      if (!slot.active) continue;
      slot.life += dt;
      if (slot.life >= slot.maxLife) {
        slot.active = false;
        _mat4.makeTranslation(0, -100, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        dirtyP = true;
        continue;
      }
      slot.vy -= 7.8 * dt;
      slot.x += slot.vx * dt;
      slot.y += slot.vy * dt;
      slot.z += slot.vz * dt;
      const k = Math.max(0.05, 1 - slot.life / slot.maxLife);
      _scale.setScalar(slot.size * k);
      _euler.set(0, 0, 0);
      _quat.setFromEuler(_euler);
      _v1.set(slot.x, slot.y, slot.z);
      _mat4.compose(_v1, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, slot.color);
      dirtyP = true;
    }
    if (dirtyP) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onBlurBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    dom.removeEventListener('wheel', this.onWheelBound);
    dom.removeEventListener('contextmenu', this.onContextMenuBound);
    dom.removeEventListener('webglcontextlost', this.onContextLostBound);

    this.floorDirtTex.dispose();
    this.wallDirtTex.dispose();
    this.shadowTex.dispose();
    this.causticsTex.dispose();
    this.composer?.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}

export { DIRT_TYPES };
