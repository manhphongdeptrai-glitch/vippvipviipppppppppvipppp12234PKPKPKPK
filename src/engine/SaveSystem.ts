import { EvolutionTier } from './EvolutionDatabase';
import { OutfitStyleId } from './ClassDatabase';

export interface PlayerRpgSaveState {
  version: number;
  activeCharacterId: string;
  unlockedCharacterIds: string[];
  evolutionByCharacter: Record<string, EvolutionTier>;
  equippedWeaponId: string;
  equippedOutfitId: OutfitStyleId;
  gold: number;
  essence: number;
  defeatedBossIds: string[];
  completedScenarioIds: string[];
}

const SAVE_KEY = 'omega_god_rpg_save_v1';

const DEFAULT_UNLOCKED = [
  'hero-0001',
  'hero-0341',
  'hero-0671',
  'hero-1011',
  'hero-1351',
  'hero-1681',
  'hero-2001',
  'hero-2341',
  'hero-2681',
  'hero-3021',
  'hero-3361',
  'hero-3681',
  'hero-4001',
  'hero-4331',
  'hero-4661',
];

export function createDefaultSaveState(): PlayerRpgSaveState {
  return {
    version: 1,
    activeCharacterId: 'hero-0001',
    unlockedCharacterIds: [...DEFAULT_UNLOCKED],
    evolutionByCharacter: {
      'hero-0001': 2,
    },
    equippedWeaponId: 'eq-wpn-celestial-sword',
    equippedOutfitId: 'than_gioi',
    gold: 1200,
    essence: 18,
    defeatedBossIds: [],
    completedScenarioIds: [],
  };
}

export function loadRpgSaveState(): PlayerRpgSaveState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultSaveState();
    }
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSaveState();
    const parsed = JSON.parse(raw) as Partial<PlayerRpgSaveState>;
    const def = createDefaultSaveState();
    return {
      version: 1,
      activeCharacterId: parsed.activeCharacterId || def.activeCharacterId,
      unlockedCharacterIds: Array.isArray(parsed.unlockedCharacterIds) && parsed.unlockedCharacterIds.length > 0
        ? Array.from(new Set([...def.unlockedCharacterIds, ...parsed.unlockedCharacterIds]))
        : def.unlockedCharacterIds,
      evolutionByCharacter: parsed.evolutionByCharacter || def.evolutionByCharacter,
      equippedWeaponId: parsed.equippedWeaponId || def.equippedWeaponId,
      equippedOutfitId: parsed.equippedOutfitId || def.equippedOutfitId,
      gold: typeof parsed.gold === 'number' ? parsed.gold : def.gold,
      essence: typeof parsed.essence === 'number' ? parsed.essence : def.essence,
      defeatedBossIds: Array.isArray(parsed.defeatedBossIds) ? parsed.defeatedBossIds : [],
      completedScenarioIds: Array.isArray(parsed.completedScenarioIds) ? parsed.completedScenarioIds : [],
    };
  } catch {
    return createDefaultSaveState();
  }
}

export function persistRpgSaveState(state: PlayerRpgSaveState): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors safely
  }
}
