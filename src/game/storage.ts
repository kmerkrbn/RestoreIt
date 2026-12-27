import { createDefaultSave } from './rules';
import type { PlayerSave } from './types';

const STORAGE_KEY = 'restore_it_save_v2';

export function loadPlayerSave(): PlayerSave {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const base = createDefaultSave();
    return {
      ...base,
      ...parsed,
      tools: { ...base.tools, ...(parsed.tools ?? {}) },
      chemicals: { ...base.chemicals, ...(parsed.chemicals ?? {}) },
      unlockedMaps: Array.isArray(parsed.unlockedMaps) && parsed.unlockedMaps.length > 0
        ? parsed.unlockedMaps
        : base.unlockedMaps,
      hiredStaff: Array.isArray(parsed.hiredStaff) ? parsed.hiredStaff : [],
      collection: Array.isArray(parsed.collection) ? parsed.collection : [],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      album: Array.isArray(parsed.album) ? parsed.album : [],
      companyLogo: parsed.companyLogo ?? base.companyLogo,
      appearance: { ...base.appearance!, ...(parsed.appearance ?? {}) },
      workshopCompletedProjects: Array.isArray(parsed.workshopCompletedProjects) ? parsed.workshopCompletedProjects : [],
      workshopBestScore: typeof parsed.workshopBestScore === 'number' ? parsed.workshopBestScore : 0,
    };
  } catch {
    return createDefaultSave();
  }
}

export function persistPlayerSave(save: PlayerSave): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetPlayerSave(): PlayerSave {
  const fresh = createDefaultSave();
  persistPlayerSave(fresh);
  return fresh;
}
