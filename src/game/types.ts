export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type DirtType = 'algae' | 'mud' | 'lime' | 'rust' | 'oil' | 'stain';

export type ToolId =
  | 'skimmer'
  | 'brush'
  | 'sponge'
  | 'vacuum'
  | 'pressure'
  | 'foam'
  | 'chemical'
  | 'robot';

export type ChemicalId = 'none' | 'algaecide' | 'descaler' | 'degreaser' | 'general' | 'balancer';

export type MapId = 'backyard' | 'hotel' | 'olympic' | 'car' | 'camper' | 'house_facade';

export type JobKind = 'pool' | 'car' | 'camper' | 'house_facade';

export type WeatherId = 'sunny' | 'cloudy' | 'rainy' | 'storm';

export type AtmosphereId = 'day' | 'sunset' | 'night_spot';

export type CompanyLogoId = 'droplet' | 'sparkles' | 'shield' | 'sun' | 'waves' | 'crown';

export type TileFinishId = 'mosaic_blue' | 'turquoise' | 'marble_white' | 'royal_navy';
export type DeckFinishId = 'travertine' | 'teak' | 'slate';
export type LightFinishId = 'off' | 'warm' | 'crystal' | 'azure';

export type ModalTab =
  | 'shop'
  | 'chemistry'
  | 'restoration'
  | 'contracts'
  | 'album'
  | 'character'
  | 'achievements'
  | 'company'
  | 'collection'
  | 'workshop'
  | 'online';

export interface PlayerAppearance {
  skinColor: string;
  shirtColor: string;
  pantsColor: string;
  capColor: string;
  hairColor: string;
  beltColor: string;
  glasses: boolean;
}

export interface AlbumEntry {
  id: string;
  mapId: MapId;
  mapName: string;
  client: string;
  overallPct: number;
  stars: number;
  rewardCoins: number;
  elapsedSec: number;
  dateStr: string;
  beforeImg: string;
  afterImg: string;
}

export interface StoryContractDef {
  id: string;
  title: string;
  client: string;
  story: string;
  mapId: MapId;
  atmosphere: AtmosphereId;
  weather: WeatherId;
  limitSec: number;
  bonusCoins: number;
  bonusGems: number;
}

export interface BasketState {
  plastic: number;
  organic: number;
  max: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  metric: 'debris' | 'cells' | 'contracts' | 'collection' | 'toolsUnlocked' | 'staff' | 'level' | 'prestige';
  target: number;
  rewardCoins: number;
  rewardGems: number;
}

export interface RewardPopupEvent {
  id: number;
  text: string;
  tone: 'coin' | 'xp' | 'gem' | 'info';
}

export interface ToolDef {
  id: ToolId;
  key: number;
  name: string;
  role: string;
  baseCost: number;
  gemCost: number;
  power: number;
  radius: number; // in grid cells
  wearRate: number;
  maxDurability: number;
  upgradeCostBase: number;
  starter: boolean;
  effectiveAgainst: Partial<Record<DirtType, number>>;
  canScoopDebris: boolean;
  maxReach: number; // physical reach in meters from player
}

export interface ChemicalDef {
  id: ChemicalId;
  name: string;
  role: string;
  costPerRefill: number;
  refillAmount: number;
  color: string;
  effectiveAgainst: Partial<Record<DirtType, number>>;
  penaltyMultiplier: number;
}

export interface MapDef {
  id: MapId;
  jobKind: JobKind;
  name: string;
  client: string;
  subtitle: string;
  width: number;  // main cleanable pad X meters
  length: number; // main cleanable pad Z meters
  depth: number;  // pool depth Y meters (0 for surface sites)
  gridW: number;  // dirt grid X cells
  gridH: number;  // dirt grid Z cells
  wallRows: number; // dirt grid rows for interior walls / upper sides
  rewardCoins: number;
  rewardGems: number;
  requiredLevel: number;
  debrisCount: number;
  lostItemCount: number;
  targetPhMin: number;
  targetPhMax: number;
  baseTemp: number;
  difficulty: string;
  dirtProfile: Record<DirtType, number>;
}

export interface DebrisItem {
  id: string;
  kind: 'leaf' | 'bottle' | 'twig' | 'bug' | 'can' | 'bag' | 'toy';
  x: number;
  z: number;
  floating: boolean;
  rot: number;
  collected: boolean;
  scale: number;
}

export interface LostItem {
  id: string;
  kind: 'coin' | 'ring' | 'watch' | 'compass' | 'relic';
  name: string;
  rarity: 'Sıradan' | 'Nadir' | 'Epik';
  valueCoins: number;
  valueGems: number;
  x: number;
  z: number;
  found: boolean;
}

export interface RestorationState {
  tile: TileFinishId;
  deck: DeckFinishId;
  light: LightFinishId;
  loungers: boolean;
  umbrella: boolean;
  fountain: boolean;
}

export interface WaterState {
  level: number; // 0 (drained) to 1 (full)
  targetLevel: number; // 0, 0.35, 1 etc.
  turbidity: number; // 0 (crystal) to 1 (swamp)
  ph: number; // 6.0 to 8.5, target 7.2 - 7.6
  chlorine: number; // 0 to 100
  temperature: number; // °C
  filterHealth: number; // 0 to 100
  pumpHealth: number; // 0 to 100
  draining: boolean;
  filling: boolean;
}

export interface OwnedToolState {
  unlocked: boolean;
  level: number;
  durability: number;
}

export interface StaffMember {
  id: string;
  name: string;
  role: 'Yüzey Temizleyici' | 'Havuz Bakım Uzmanı' | 'Makine Operatörü';
  zone: 'surface' | 'floor' | 'pump';
  color: string;
  cost: number;
  ratePerSec: number;
  hired: boolean;
}

export interface PlayerSave {
  version: number;
  companyName: string;
  companyLogo?: CompanyLogoId;
  playerName: string;
  coins: number;
  gems: number;
  xp: number;
  level: number;
  reputation: number;
  prestige: number;
  completedContracts: number;
  totalCleanedCells: number;
  totalDebrisCollected: number;
  tools: Record<ToolId, OwnedToolState>;
  chemicals: Record<Exclude<ChemicalId, 'none'>, number>;
  hiredStaff: string[];
  unlockedMaps: MapId[];
  collection: Array<{ id: string; kind: LostItem['kind']; name: string; rarity: LostItem['rarity']; valueCoins: number; count: number }>;
  achievements: string[];
  album?: AlbumEntry[];
  muted: boolean;
  mouseSensitivity?: number;
  invertY?: boolean;
  appearance?: PlayerAppearance;
  workshopCompletedProjects: string[];
  workshopBestScore: number;
}

export interface RemotePlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  tool: ToolId;
  active: boolean;
  aimX: number;
  aimY: number;
  aimZ: number;
  cleanedCount: number;
}

export interface RoomPoolSnapshot {
  roomId: string;
  mapId: MapId;
  weather: WeatherId;
  gridW: number;
  gridH: number;
  wallRows: number;
  floorDirt: number[]; // 0..1 remaining dirt
  floorType: number[]; // index into DIRT_TYPES
  floorFoam: number[]; // 0..1 active foam softening
  wallDirt: number[]; // 4 walls flattened
  wallType: number[];
  debris: DebrisItem[];
  lostItems: LostItem[];
  water: WaterState;
  restoration: RestorationState;
  robotActive: boolean;
  robotX: number;
  robotZ: number;
  players: RemotePlayer[];
  startedAt: number;
  completed: boolean;
}

export interface CleanStats {
  floorPct: number;
  wallPct: number;
  surfacePct: number;
  debrisCleared: number;
  debrisTotal: number;
  debrisPct: number;
  lostFound: number;
  lostTotal: number;
  waterQualityPct: number;
  assetPct?: number;
  overallPct: number;
  readyToFinish: boolean;
  stars: number;
}

export interface LeaderboardEntry {
  playerName: string;
  companyName: string;
  score: number;
  completedContracts: number;
  prestige: number;
  updatedAt: number;
}

export interface HudSnapshot {
  cleanStats: CleanStats;
  water: WaterState;
  activeTool: ToolId;
  activeChemical: ChemicalId;
  cameraMode: 'third' | 'first';
  weather: WeatherId;
  atmosphere: AtmosphereId;
  mapId: MapId;
  jobKind: JobKind;
  roomId: string | null;
  connected: boolean;
  remotePlayers: RemotePlayer[];
  nearPump: boolean;
  nearRecycle: boolean;
  basket: BasketState;
  robotActive: boolean;
  toast: string | null;
  playerPos: { x: number; z: number };
  restoration: RestorationState;
  pointerLocked: boolean;
  motionBlurAmount: number;
  aimDirtType: DirtType | null;
  aimDirtAmount: number;
  aimOutOfRange: boolean;
  aimTargetKind: 'debris_float' | 'debris_sunk' | 'lost' | 'pump' | null;
  canAffordUpgrade: boolean;
  activeStoryTitle: string | null;
  storyTimeLeft: number | null;
}

export interface CompletionSummary {
  mapName: string;
  client: string;
  stars: number;
  overallPct: number;
  waterQualityPct: number;
  debrisCleared: number;
  lostFound: number;
  rewardCoins: number;
  rewardGems: number;
  xpGained: number;
  elapsedSec: number;
  storyBonusText?: string;
}
