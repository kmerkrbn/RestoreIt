import { CHEMICALS, DIRT_TYPES, MAPS, TOOL_TIER_NAMES, TOOLS } from './catalog';
import type {
  AchievementDef,
  ChemicalId,
  CleanStats,
  DebrisItem,
  DirtType,
  LostItem,
  MapId,
  PlayerAppearance,
  PlayerSave,
  RoomPoolSnapshot,
  ToolId,
  WaterState,
} from './types';

export const DEFAULT_APPEARANCE: PlayerAppearance = {
  skinColor: '#d9aa82',
  shirtColor: '#0ea5e9',
  pantsColor: '#1e2b3a',
  capColor: '#0f172a',
  hairColor: '#261d15',
  beltColor: '#5c4028',
  glasses: true,
};

/** Deterministic PRNG for reproducible pool generation */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sanitizeRoomCode(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
  return cleaned || 'HAVUZ-101';
}

export function generateRoomCode(rand: () => number = Math.random): string {
  const num = Math.floor(100 + rand() * 899);
  return `HAVUZ-${num}`;
}

/** Stable seed so every player joining the same cloud room sees the same pool layout. */
export function seedFromRoomCode(roomId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < roomId.length; i++) {
    hash ^= roomId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function pickDirtType(profile: Record<DirtType, number>, r: number): number {
  let acc = 0;
  for (let i = 0; i < DIRT_TYPES.length; i++) {
    acc += profile[DIRT_TYPES[i]] ?? 0;
    if (r <= acc) return i;
  }
  return 0;
}

export function createInitialPoolSnapshot(
  roomId: string,
  mapId: MapId,
  seed = Date.now(),
): RoomPoolSnapshot {
  const map = MAPS[mapId];
  const rand = mulberry32(seed);
  const floorLen = map.gridW * map.gridH;
  const floorDirt = new Array<number>(floorLen);
  const floorType = new Array<number>(floorLen);
  const floorFoam = new Array<number>(floorLen).fill(0);

  // Build heavy multi-layered organic dirt patches so the pool starts deeply neglected
  const patchCount = Math.floor(map.gridW * 1.15);
  const patches: Array<{ x: number; y: number; r: number; type: number; strength: number }> = [];
  for (let i = 0; i < patchCount; i++) {
    patches.push({
      x: rand() * map.gridW,
      y: rand() * map.gridH,
      r: 2.8 + rand() * 4.8,
      type: pickDirtType(map.dirtProfile, rand()),
      strength: 0.72 + rand() * 0.28,
    });
  }

  for (let gy = 0; gy < map.gridH; gy++) {
    for (let gx = 0; gx < map.gridW; gx++) {
      const idx = gy * map.gridW + gx;
      // Thick neglected sludge/algae baseline
      let d = 0.8 + rand() * 0.18;
      let dominantType = pickDirtType(map.dirtProfile, rand());
      let bestWeight = 0;
      for (const p of patches) {
        const dist = Math.hypot(gx - p.x, gy - p.y);
        if (dist < p.r) {
          const w = (1 - dist / p.r) * p.strength;
          d = Math.min(1, d + w * 0.35);
          if (w > bestWeight) {
            bestWeight = w;
            dominantType = p.type;
          }
        }
      }
      // Heavy mineral lime & algae ring near edges
      const edgeDist = Math.min(gx, gy, map.gridW - 1 - gx, map.gridH - 1 - gy);
      if (edgeDist < 3) {
        d = Math.min(1, d + 0.18);
        if (rand() < 0.55) dominantType = edgeDist < 1 ? 2 : 0;
      }
      floorDirt[idx] = Math.round(Math.min(1, Math.max(0.62, d)) * 100) / 100;
      floorType[idx] = dominantType;
    }
  }

  // 4 interior walls: north (gridW), south (gridW), west (gridH), east (gridH)
  const wallColsTotal = (map.gridW + map.gridH) * 2;
  const wallLen = wallColsTotal * map.wallRows;
  const wallDirt = new Array<number>(wallLen);
  const wallType = new Array<number>(wallLen);
  for (let row = 0; row < map.wallRows; row++) {
    const isWaterline = row >= 1 && row <= 3;
    for (let col = 0; col < wallColsTotal; col++) {
      const idx = row * wallColsTotal + col;
      const base = isWaterline ? 0.96 : row === 0 ? 0.86 : 0.8;
      wallDirt[idx] = Math.round(Math.min(1, base + (rand() - 0.3) * 0.18) * 100) / 100;
      if (isWaterline && rand() < 0.55) {
        wallType[idx] = 2; // lime crust
      } else if (rand() < 0.25) {
        wallType[idx] = 3; // rust drip
      } else if (rand() < 0.12) {
        wallType[idx] = 4; // oil scum
      } else {
        wallType[idx] = 0; // thick algae
      }
    }
  }

  // Dense floating surface-only debris (7 rich kinds) kept cleanly away from pool walls
  const debris: DebrisItem[] = [];
  const kinds: DebrisItem['kind'][] = ['leaf', 'bottle', 'twig', 'bug', 'can', 'bag', 'toy'];
  const wallPadX = 1.45;
  const wallPadZ = 1.45;
  const maxX = Math.max(1.5, map.width * 0.5 - wallPadX);
  const maxZ = Math.max(1.5, map.length * 0.5 - wallPadZ);
  for (let i = 0; i < map.debrisCount; i++) {
    let kind: DebrisItem['kind'];
    const roll = rand();
    if (roll < 0.32) kind = 'leaf';
    else if (roll < 0.49) kind = 'bottle';
    else if (roll < 0.62) kind = 'twig';
    else if (roll < 0.74) kind = 'can';
    else if (roll < 0.84) kind = 'bag';
    else if (roll < 0.92) kind = 'bug';
    else kind = 'toy';

    // Natural surface drift clusters kept strictly clear of pool walls, ladders, and corners
    let dx = (rand() * 2 - 1) * maxX;
    let dz = (rand() * 2 - 1) * maxZ;
    if (rand() < 0.34) {
      const sx = rand() < 0.5 ? -1 : 1;
      const sz = rand() < 0.5 ? -1 : 1;
      dx = sx * (maxX * (0.48 + rand() * 0.48));
      dz = sz * (maxZ * (0.46 + rand() * 0.5));
    }
    dx = Math.max(-maxX, Math.min(maxX, dx));
    dz = Math.max(-maxZ, Math.min(maxZ, dz));

    debris.push({
      id: `d_${mapId}_${i}`,
      kind: kinds.includes(kind) ? kind : 'leaf',
      x: dx,
      z: dz,
      floating: true,
      rot: rand() * Math.PI * 2,
      collected: false,
      scale: 0.78 + rand() * 0.48,
    });
  }

  // Lost collectible items resting on the pool floor (also kept clear of walls)
  const lostItems: LostItem[] = [];
  const lostCatalog: Array<{ kind: LostItem['kind']; name: string; rarity: LostItem['rarity']; valueCoins: number; valueGems: number }> = [
    { kind: 'coin', name: 'Eski Madeni Para', rarity: 'Sıradan', valueCoins: 18, valueGems: 0 },
    { kind: 'ring', name: 'Altın Alyans', rarity: 'Nadir', valueCoins: 45, valueGems: 0 },
    { kind: 'watch', name: 'Klasik Kol Saati', rarity: 'Nadir', valueCoins: 65, valueGems: 0 },
    { kind: 'compass', name: 'Pirinç Pusula', rarity: 'Epik', valueCoins: 110, valueGems: 1 },
    { kind: 'relic', name: 'Antik Amfora Parçası', rarity: 'Epik', valueCoins: 150, valueGems: 1 },
  ];
  for (let i = 0; i < map.lostItemCount; i++) {
    const tpl = lostCatalog[i % lostCatalog.length];
    lostItems.push({
      id: `li_${mapId}_${i}`,
      kind: tpl.kind,
      name: tpl.name,
      rarity: tpl.rarity,
      valueCoins: tpl.valueCoins,
      valueGems: tpl.valueGems,
      x: (rand() - 0.5) * (map.width - 3.0),
      z: (rand() - 0.5) * (map.length - 3.0),
      found: false,
    });
  }

  return {
    roomId: sanitizeRoomCode(roomId),
    mapId,
    weather: 'sunny',
    gridW: map.gridW,
    gridH: map.gridH,
    wallRows: map.wallRows,
    floorDirt,
    floorType,
    floorFoam,
    wallDirt,
    wallType,
    debris,
    lostItems,
    water: {
      level: 0.96,
      targetLevel: 0.96,
      turbidity: 0.88,
      ph: 6.45 + Math.round(rand() * 3) * 0.1,
      chlorine: 22,
      temperature: map.baseTemp,
      filterHealth: 32,
      pumpHealth: 54,
      draining: false,
      filling: false,
    },
    restoration: {
      tile: 'mosaic_blue',
      deck: 'travertine',
      light: 'off',
      loungers: false,
      umbrella: false,
      fountain: false,
    },
    robotActive: false,
    robotX: 0,
    robotZ: 0,
    players: [],
    startedAt: Date.now(),
    completed: false,
  };
}

export function getUpgradeCost(toolId: ToolId, currentLevel: number): number {
  const def = TOOLS[toolId];
  return Math.round(def.upgradeCostBase * Math.pow(1.75, Math.max(0, currentLevel - 1)));
}

export function getToolUpgradeStats(toolId: ToolId, level: number) {
  const def = TOOLS[toolId];
  const power = Math.round(def.power * (1 + (level - 1) * 0.34) * 100) / 100;
  const radius = Math.round(def.radius * (1 + (level - 1) * 0.14) * 100) / 100;
  const durabilityBonus = Math.round((level - 1) * 16);
  const nextPower = Math.round(def.power * (1 + level * 0.34) * 100) / 100;
  const nextRadius = Math.round(def.radius * (1 + level * 0.14) * 100) / 100;
  const nextDurabilityBonus = Math.round(level * 16);
  const tierName = TOOL_TIER_NAMES[Math.min(TOOL_TIER_NAMES.length - 1, Math.max(0, level - 1))];
  const nextTierName = TOOL_TIER_NAMES[Math.min(TOOL_TIER_NAMES.length - 1, Math.max(0, level))];
  return {
    power,
    radius,
    durabilityBonus,
    nextPower,
    nextRadius,
    nextDurabilityBonus,
    tierName,
    nextTierName,
  };
}

export function getRepairCost(durability: number, toolId: ToolId): number {
  const missing = Math.max(0, 100 - durability);
  if (missing <= 1) return 0;
  const weight = toolId === 'robot' || toolId === 'pressure' ? 0.65 : 0.35;
  return Math.max(8, Math.round(missing * weight));
}

export function computeCleanPower(params: {
  toolId: ToolId;
  toolLevel: number;
  durability: number;
  dirtType: DirtType;
  chemicalId: ChemicalId;
  hasChemicalStock: boolean;
  foamLevel: number;
  prestige: number;
}): number {
  const tool = TOOLS[params.toolId];
  const baseEff = tool.effectiveAgainst[params.dirtType] ?? 0.5;
  const levelBoost = 1 + (params.toolLevel - 1) * 0.34;
  const durabilityFactor = params.durability > 15 ? 1 : params.durability > 0 ? 0.55 : 0.25;
  const foamBoost = 1 + Math.min(1, Math.max(0, params.foamLevel)) * 0.85;
  const prestigeBoost = 1 + params.prestige * 0.15;

  let chemFactor = 1;
  if (params.toolId === 'chemical') {
    const chem = CHEMICALS[params.chemicalId];
    if (params.chemicalId === 'none' || !params.hasChemicalStock) {
      chemFactor = 0.25;
    } else if (chem.effectiveAgainst[params.dirtType]) {
      chemFactor = chem.effectiveAgainst[params.dirtType]!;
    } else {
      chemFactor = chem.penaltyMultiplier;
    }
  } else if (params.chemicalId !== 'none' && params.hasChemicalStock) {
    const chem = CHEMICALS[params.chemicalId];
    if (chem.effectiveAgainst[params.dirtType]) {
      chemFactor = 1 + (chem.effectiveAgainst[params.dirtType]! - 1) * 0.22;
    }
  }

  return tool.power * baseEff * levelBoost * durabilityFactor * foamBoost * chemFactor * prestigeBoost;
}

/** Apply brush/washer delta idempotently to floor or wall arrays */
export function applySurfaceCleanDelta(
  dirtArr: number[],
  typeArr: number[],
  foamArr: number[] | null,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  amount: number,
  mode: 'clean' | 'foam',
  toolId: ToolId,
  toolLevel: number,
  durability: number,
  chemicalId: ChemicalId,
  hasChemStock: boolean,
  prestige: number,
): { changed: Array<{ idx: number; val: number; foam?: number }>; cleanedDelta: number } {
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius));
  const changed: Array<{ idx: number; val: number; foam?: number }> = [];
  let cleanedDelta = 0;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist > radius) continue;
      const idx = y * width + x;
      const falloff = Math.max(0.2, 1 - (dist / radius) * 0.72);

      if (mode === 'foam' && foamArr) {
        const nextFoam = Math.min(1, foamArr[idx] + amount * falloff * 1.6);
        const lightClean = Math.min(dirtArr[idx], amount * falloff * 0.22);
        const nextVal = Math.max(0, dirtArr[idx] - lightClean);
        if (nextFoam - foamArr[idx] > 0.015 || lightClean > 0.008) {
          foamArr[idx] = Math.round(nextFoam * 100) / 100;
          dirtArr[idx] = Math.round(nextVal * 100) / 100;
          cleanedDelta += lightClean;
          changed.push({ idx, val: dirtArr[idx], foam: foamArr[idx] });
        }
        continue;
      }

      if (dirtArr[idx] <= 0.001) continue;
      const dirtType = DIRT_TYPES[typeArr[idx] ?? 0] ?? 'algae';
      const foamLevel = foamArr ? foamArr[idx] : 0;
      const power = computeCleanPower({
        toolId,
        toolLevel,
        durability,
        dirtType,
        chemicalId,
        hasChemicalStock: hasChemStock,
        foamLevel,
        prestige,
      });
      const step = amount * falloff * power;
      const prev = dirtArr[idx];
      const next = prev - step < 0.08 ? 0 : Math.max(0, prev - step);
      const delta = prev - next;
      if (delta > 0.005) {
        dirtArr[idx] = Math.round(next * 100) / 100;
        if (foamArr && foamArr[idx] > 0) {
          foamArr[idx] = Math.round(Math.max(0, foamArr[idx] - delta * 0.8) * 100) / 100;
        }
        cleanedDelta += delta;
        changed.push({ idx, val: dirtArr[idx], ...(foamArr ? { foam: foamArr[idx] } : {}) });
      }
    }
  }
  return { changed, cleanedDelta };
}

export function calculateWaterQualityPct(water: WaterState, surfacePct: number): number {
  const phDiff = Math.abs(water.ph - 7.4);
  const phScore = Math.max(0, 100 - phDiff * 90);
  const clarityScore = Math.max(0, (1 - water.turbidity) * 100);
  const levelScore = Math.min(100, water.level * 100);
  const filterScore = water.filterHealth;
  const pumpScore = water.pumpHealth;
  const chlorScore = Math.max(0, 100 - Math.abs(water.chlorine - 65) * 1.4);

  const raw =
    clarityScore * 0.3 +
    phScore * 0.2 +
    levelScore * 0.2 +
    filterScore * 0.12 +
    pumpScore * 0.08 +
    chlorScore * 0.1;

  // Water quality can't exceed cleanliness heavily
  return Math.round(Math.min(100, Math.min(raw, surfacePct * 0.85 + 25)));
}

export function computeCleanStats(pool: RoomPoolSnapshot): CleanStats {
  let floorSum = 0;
  for (let i = 0; i < pool.floorDirt.length; i++) {
    floorSum += pool.floorDirt[i];
  }
  const floorPct = pool.floorDirt.length
    ? Math.round((1 - floorSum / pool.floorDirt.length) * 100)
    : 100;

  let wallSum = 0;
  for (let i = 0; i < pool.wallDirt.length; i++) {
    wallSum += pool.wallDirt[i];
  }
  const wallPct = pool.wallDirt.length
    ? Math.round((1 - wallSum / pool.wallDirt.length) * 100)
    : 100;

  const surfacePct = Math.round(floorPct * 0.68 + wallPct * 0.32);

  const debrisTotal = pool.debris.length;
  const debrisCleared = pool.debris.filter((d) => d.collected).length;
  const debrisPct = debrisTotal ? Math.round((debrisCleared / debrisTotal) * 100) : 100;

  const lostTotal = pool.lostItems.length;
  const lostFound = pool.lostItems.filter((l) => l.found).length;

  const map = MAPS[pool.mapId];
  const isPool = map.jobKind === 'pool';
  const waterQualityPct = isPool ? calculateWaterQualityPct(pool.water, surfacePct) : 100;

  const overallPct = isPool
    ? Math.round(surfacePct * 0.58 + debrisPct * 0.22 + waterQualityPct * 0.2)
    : Math.round(surfacePct * 0.72 + debrisPct * 0.28);
  const readyToFinish = isPool
    ? surfacePct >= 92 && debrisPct >= 90 && pool.water.level >= 0.85
    : surfacePct >= 90 && debrisPct >= 88;
  const stars = overallPct >= 96 ? 3 : overallPct >= 90 ? 2 : overallPct >= 82 ? 1 : 0;

  return {
    floorPct: Math.max(0, Math.min(100, floorPct)),
    wallPct: Math.max(0, Math.min(100, wallPct)),
    surfacePct: Math.max(0, Math.min(100, surfacePct)),
    debrisCleared,
    debrisTotal,
    debrisPct,
    lostFound,
    lostTotal,
    waterQualityPct: Math.max(0, Math.min(100, waterQualityPct)),
    overallPct: Math.max(0, Math.min(100, overallPct)),
    readyToFinish,
    stars,
  };
}

export function stepWaterSimulation(water: WaterState, surfacePct: number, debrisPct: number, dt: number): WaterState {
  let { level, turbidity, ph, chlorine, filterHealth, pumpHealth, draining, filling } = water;
  const rate = 0.085 * (0.5 + (pumpHealth / 100) * 0.7);

  if (draining) {
    level = Math.max(0, level - rate * dt);
    if (level <= 0.005) {
      level = 0;
      draining = false;
    }
  } else if (filling) {
    level = Math.min(1, level + rate * 1.15 * dt);
    // Fresh water dilutes turbidity depending on cleanliness & filter health
    const targetTurb = Math.max(0.03, (1 - surfacePct / 100) * 0.72 + (1 - filterHealth / 100) * 0.22);
    turbidity += (targetTurb - turbidity) * Math.min(1, dt * 0.85);
    ph += (7.4 - ph) * Math.min(1, dt * 0.14);
    chlorine += (62 - chlorine) * Math.min(1, dt * 0.18);
    if (level >= 0.995) {
      level = 1;
      filling = false;
    }
  } else {
    // Passive filtration slowly clears water when filter & pump are healthy
    const idealTurb = Math.max(
      0.03,
      (1 - surfacePct / 100) * 0.68 + (1 - debrisPct / 100) * 0.15 + (1 - filterHealth / 100) * 0.2,
    );
    const filterSpeed = (filterHealth / 100) * (pumpHealth / 100) * 0.14;
    turbidity += (idealTurb - turbidity) * Math.min(1, dt * (0.04 + filterSpeed));
  }

  return {
    ...water,
    level,
    targetLevel: draining ? 0 : filling ? 1 : level,
    turbidity: Math.max(0.02, Math.min(1, turbidity)),
    ph: Math.max(6.0, Math.min(8.5, ph)),
    chlorine: Math.max(0, Math.min(100, chlorine)),
    draining,
    filling,
  };
}

export function applyBalancerChemical(water: WaterState): WaterState {
  const nextPh = water.ph + (7.4 - water.ph) * 0.65;
  const nextChlor = water.chlorine + (65 - water.chlorine) * 0.65;
  const nextTurb = Math.max(0.03, water.turbidity - 0.18);
  return {
    ...water,
    ph: Math.round(nextPh * 100) / 100,
    chlorine: Math.round(nextChlor),
    turbidity: Math.round(nextTurb * 100) / 100,
  };
}

export function calculateLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(xp / 180)) + 1);
}

export function getXpProgress(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  pct: number;
} {
  const level = calculateLevelFromXp(xp);
  const startXp = (level - 1) * (level - 1) * 180;
  const endXp = level * level * 180;
  const span = Math.max(1, endXp - startXp);
  const pct = Math.max(0, Math.min(100, Math.round(((xp - startXp) / span) * 100)));
  return {
    level,
    currentLevelXp: Math.max(0, xp - startXp),
    nextLevelXp: span,
    pct,
  };
}

export function getAchievementProgress(
  def: AchievementDef,
  save: PlayerSave,
): { current: number; target: number; complete: boolean; claimed: boolean } {
  let current = 0;
  if (def.metric === 'debris') current = save.totalDebrisCollected;
  else if (def.metric === 'cells') current = save.totalCleanedCells;
  else if (def.metric === 'contracts') current = save.completedContracts;
  else if (def.metric === 'collection') current = save.collection.length;
  else if (def.metric === 'toolsUnlocked') {
    current = Object.values(save.tools).filter((t) => t.unlocked).length;
  } else if (def.metric === 'staff') current = save.hiredStaff.length;
  else if (def.metric === 'level') current = save.level;
  else if (def.metric === 'prestige') current = save.prestige;

  return {
    current: Math.min(def.target, current),
    target: def.target,
    complete: current >= def.target,
    claimed: save.achievements.includes(def.id),
  };
}

export function isPlasticDebris(kind: DebrisItem['kind']): boolean {
  return kind === 'bottle' || kind === 'can' || kind === 'bag' || kind === 'toy';
}

export function createDefaultSave(): PlayerSave {
  return {
    version: 1,
    companyName: 'AquaRestorasyon',
    companyLogo: 'droplet',
    playerName: 'Kaptan',
    coins: 50,
    gems: 0,
    xp: 0,
    level: 1,
    reputation: 0,
    prestige: 0,
    completedContracts: 0,
    totalCleanedCells: 0,
    totalDebrisCollected: 0,
    tools: {
      skimmer: { unlocked: true, level: 1, durability: 100 },
      brush: { unlocked: true, level: 1, durability: 100 },
      sponge: { unlocked: true, level: 1, durability: 100 },
      vacuum: { unlocked: true, level: 1, durability: 100 },
      pressure: { unlocked: false, level: 1, durability: 100 },
      foam: { unlocked: false, level: 1, durability: 100 },
      chemical: { unlocked: false, level: 1, durability: 100 },
      robot: { unlocked: false, level: 1, durability: 100 },
    },
    chemicals: {
      algaecide: 100,
      descaler: 60,
      degreaser: 60,
      general: 100,
      balancer: 100,
    },
    hiredStaff: [],
    unlockedMaps: ['backyard', 'car', 'camper'],
    collection: [],
    achievements: [],
    album: [],
    muted: false,
    mouseSensitivity: 1.0,
    invertY: false,
    appearance: { ...DEFAULT_APPEARANCE },
    workshopCompletedProjects: [],
    workshopBestScore: 0,
  };
}
