import { CameraAnglePreset, SkillGroupKey } from '../types/game';
import { CHARACTER_BY_ID, CHARACTER_DATABASE, CharacterClass, CharacterDefinition } from './CharacterDatabase';

export type SkillCategory =
  | 'melee'
  | 'ranged'
  | 'aoe'
  | 'mobility'
  | 'defense'
  | 'summon'
  | 'ultimate';

export type SkillEffectType =
  | 'none'
  | 'stun'
  | 'slow'
  | 'armorBreak'
  | 'shield'
  | 'counter'
  | 'stealth'
  | 'teleport'
  | 'lifesteal'
  | 'summon'
  | 'airborne'
  | 'timeFreeze'
  | 'reverseGravity'
  | 'transform';

export type SkillVfxType =
  | 'slash'
  | 'beam'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'meteor'
  | 'shockwave'
  | 'dragon'
  | 'void'
  | 'holy'
  | 'tornado'
  | 'lava'
  | 'water'
  | 'portal'
  | 'galaxy';

export type SkillAnimType =
  | 'auto'
  | 'flyDive'
  | 'slide'
  | 'teleport'
  | 'pillar'
  | 'vortex'
  | 'kick'
  | 'flurry'
  | 'counter'
  | 'cast'
  | 'transform'
  | 'slash'
  | 'ranged';

export interface SkillArchetype {
  slot: number; // 1..60
  archetypeName: string;
  group: SkillGroupKey;
  category: SkillCategory;
  castRange: number;
  hitboxRadius: number;
  damageMultiplier: number;
  cooldown: number;
  mpCost: number;
  castTime: number;
  knockback: number;
  effect: SkillEffectType;
  vfxType: SkillVfxType;
  projectileSpeed: number;
  isMultiHit?: boolean;
  animType?: SkillAnimType;
  cameraHint?: CameraAnglePreset | 'none';
  supernaturalKey?: string;
}

export interface SkillConfig extends SkillArchetype {
  id: string;
  characterId: string;
  name: string;
  colorHex: number;
}

export const SKILLS_PER_CHARACTER = 60;
export const TOTAL_SKILLS_COUNT = CHARACTER_DATABASE.length * SKILLS_PER_CHARACTER; // 5,000 * 60 = 300,000 skills

export const SKILL_GROUPS: Array<{ key: SkillGroupKey; label: string; slots: number[] }> = [
  { key: 'core', label: 'Cốt Lõi (1–30)', slots: [2, 8, 14, 18, 25, 30] },
  { key: 'elemental', label: 'Nguyên Tố (31–36)', slots: [31, 32, 33, 34, 35, 36] },
  { key: 'spacetime', label: 'Không-Thời Gian (37–42)', slots: [37, 38, 39, 40, 41, 42] },
  { key: 'martial', label: 'Võ Thuật (43–48)', slots: [43, 44, 45, 46, 47, 48] },
  { key: 'summon', label: 'Triệu Hồi (49–54)', slots: [49, 50, 51, 52, 53, 54] },
  { key: 'ultimate', label: 'Tối Thượng (55–60)', slots: [55, 56, 57, 58, 59, 60] },
];

export const SKILL_ARCHETYPES_30: SkillArchetype[] = [
  { slot: 1, group: 'core', archetypeName: 'Đánh thường', category: 'melee', castRange: 3.5, hitboxRadius: 2.3, damageMultiplier: 1.0, cooldown: 0.45, mpCost: 0, castTime: 0.14, knockback: 2.2, effect: 'none', vfxType: 'slash', projectileSpeed: 0, animType: 'slash' },
  { slot: 2, group: 'core', archetypeName: 'Liên hoàn quyền', category: 'melee', castRange: 3.5, hitboxRadius: 2.8, damageMultiplier: 1.48, cooldown: 2.4, mpCost: 12, castTime: 0.22, knockback: 3.5, effect: 'none', vfxType: 'shockwave', projectileSpeed: 0, isMultiHit: true, animType: 'flurry' },
  { slot: 3, group: 'core', archetypeName: 'Đá xoay', category: 'melee', castRange: 3.8, hitboxRadius: 3.4, damageMultiplier: 1.45, cooldown: 3.0, mpCost: 15, castTime: 0.2, knockback: 4.5, effect: 'none', vfxType: 'slash', projectileSpeed: 0, animType: 'kick' },
  { slot: 4, group: 'core', archetypeName: 'Cú đấm năng lượng', category: 'melee', castRange: 4.2, hitboxRadius: 3.0, damageMultiplier: 1.7, cooldown: 3.5, mpCost: 18, castTime: 0.24, knockback: 6.5, effect: 'stun', vfxType: 'shockwave', projectileSpeed: 0, animType: 'slash', cameraHint: 'impact' },
  { slot: 5, group: 'core', archetypeName: 'Chưởng lực', category: 'ranged', castRange: 13.0, hitboxRadius: 2.0, damageMultiplier: 1.45, cooldown: 2.8, mpCost: 16, castTime: 0.18, knockback: 4.0, effect: 'none', vfxType: 'beam', projectileSpeed: 24, animType: 'ranged' },
  { slot: 6, group: 'core', archetypeName: 'Chưởng khí đẩy lùi', category: 'aoe', castRange: 5.5, hitboxRadius: 5.4, damageMultiplier: 1.35, cooldown: 4.5, mpCost: 20, castTime: 0.18, knockback: 9.2, effect: 'none', vfxType: 'shockwave', projectileSpeed: 0, animType: 'cast' },
  { slot: 7, group: 'core', archetypeName: 'Kiếm chém', category: 'melee', castRange: 3.8, hitboxRadius: 2.9, damageMultiplier: 1.5, cooldown: 2.0, mpCost: 10, castTime: 0.16, knockback: 3.4, effect: 'none', vfxType: 'slash', projectileSpeed: 0, animType: 'slash' },
  { slot: 8, group: 'core', archetypeName: 'Kiếm khí bay xa', category: 'ranged', castRange: 15.0, hitboxRadius: 2.1, damageMultiplier: 1.65, cooldown: 3.6, mpCost: 22, castTime: 0.2, knockback: 4.4, effect: 'none', vfxType: 'beam', projectileSpeed: 28, animType: 'ranged' },
  { slot: 9, group: 'core', archetypeName: 'Kiếm trận Vạn Kiếm', category: 'aoe', castRange: 8.5, hitboxRadius: 6.2, damageMultiplier: 1.95, cooldown: 7.0, mpCost: 34, castTime: 0.3, knockback: 2.8, effect: 'slow', vfxType: 'slash', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill' },
  { slot: 10, group: 'core', archetypeName: 'Phi kiếm Tam Liên', category: 'ranged', castRange: 15.5, hitboxRadius: 1.8, damageMultiplier: 1.6, cooldown: 3.2, mpCost: 20, castTime: 0.15, knockback: 3.0, effect: 'none', vfxType: 'beam', projectileSpeed: 29, animType: 'ranged' },
  { slot: 11, group: 'core', archetypeName: 'Thiên Lôi Giáng Thế', category: 'ranged', castRange: 13.5, hitboxRadius: 4.8, damageMultiplier: 2.1, cooldown: 6.0, mpCost: 30, castTime: 0.25, knockback: 3.4, effect: 'stun', vfxType: 'lightning', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill' },
  { slot: 12, group: 'core', archetypeName: 'Hỏa Cầu Bạo Liệt', category: 'ranged', castRange: 14.5, hitboxRadius: 2.6, damageMultiplier: 1.75, cooldown: 3.8, mpCost: 22, castTime: 0.22, knockback: 4.8, effect: 'none', vfxType: 'fire', projectileSpeed: 22, animType: 'ranged' },
  { slot: 13, group: 'core', archetypeName: 'Băng Tiễn Hàn Phong', category: 'ranged', castRange: 15.0, hitboxRadius: 2.0, damageMultiplier: 1.6, cooldown: 3.4, mpCost: 18, castTime: 0.18, knockback: 2.4, effect: 'slow', vfxType: 'ice', projectileSpeed: 27, animType: 'ranged' },
  { slot: 14, group: 'core', archetypeName: 'Bão Lửa Phần Thiên', category: 'aoe', castRange: 8.5, hitboxRadius: 6.4, damageMultiplier: 2.15, cooldown: 7.5, mpCost: 36, castTime: 0.32, knockback: 5.2, effect: 'none', vfxType: 'fire', projectileSpeed: 0, animType: 'pillar', cameraHint: 'skill' },
  { slot: 15, group: 'core', archetypeName: 'Sóng Xung Kích Địa Chấn', category: 'aoe', castRange: 6.2, hitboxRadius: 6.0, damageMultiplier: 1.65, cooldown: 5.2, mpCost: 24, castTime: 0.2, knockback: 7.6, effect: 'stun', vfxType: 'shockwave', projectileSpeed: 0, animType: 'cast', cameraHint: 'impact' },
  { slot: 16, group: 'core', archetypeName: 'Dịch chuyển tức thời', category: 'mobility', castRange: 14.5, hitboxRadius: 3.4, damageMultiplier: 1.35, cooldown: 6.2, mpCost: 24, castTime: 0.12, knockback: 3.2, effect: 'teleport', vfxType: 'void', projectileSpeed: 0, animType: 'teleport', cameraHint: 'tracking' },
  { slot: 17, group: 'core', archetypeName: 'Tàng hình Ẩn Sát', category: 'mobility', castRange: 9.5, hitboxRadius: 2.2, damageMultiplier: 0.95, cooldown: 9.0, mpCost: 26, castTime: 0.12, knockback: 0, effect: 'stealth', vfxType: 'void', projectileSpeed: 0, animType: 'slide' },
  { slot: 18, group: 'core', archetypeName: 'Khiên Thánh Quang', category: 'defense', castRange: 6.0, hitboxRadius: 3.2, damageMultiplier: 0.65, cooldown: 8.5, mpCost: 25, castTime: 0.15, knockback: 3.4, effect: 'shield', vfxType: 'holy', projectileSpeed: 0, animType: 'counter' },
  { slot: 19, group: 'core', archetypeName: 'Phản đòn Bất Khuất', category: 'defense', castRange: 4.8, hitboxRadius: 4.2, damageMultiplier: 1.85, cooldown: 7.0, mpCost: 22, castTime: 0.12, knockback: 6.4, effect: 'counter', vfxType: 'holy', projectileSpeed: 0, animType: 'counter', cameraHint: 'impact' },
  { slot: 20, group: 'core', archetypeName: 'Hấp Tinh Đại Pháp', category: 'ranged', castRange: 10.5, hitboxRadius: 4.0, damageMultiplier: 1.6, cooldown: 7.5, mpCost: 20, castTime: 0.24, knockback: 1.8, effect: 'lifesteal', vfxType: 'void', projectileSpeed: 0, animType: 'vortex' },
  { slot: 21, group: 'core', archetypeName: 'Triệu hồi Linh Thú', category: 'summon', castRange: 10.0, hitboxRadius: 4.4, damageMultiplier: 1.7, cooldown: 11.0, mpCost: 42, castTime: 0.35, knockback: 3.5, effect: 'summon', vfxType: 'holy', projectileSpeed: 0, animType: 'cast' },
  { slot: 22, group: 'core', archetypeName: 'Hàng Long Thập Bát Chưởng', category: 'melee', castRange: 5.2, hitboxRadius: 3.8, damageMultiplier: 2.25, cooldown: 6.2, mpCost: 30, castTime: 0.26, knockback: 8.0, effect: 'stun', vfxType: 'dragon', projectileSpeed: 0, animType: 'slash', cameraHint: 'skill' },
  { slot: 23, group: 'core', archetypeName: 'Long Trảm Phá Quân', category: 'melee', castRange: 5.8, hitboxRadius: 4.4, damageMultiplier: 2.35, cooldown: 6.8, mpCost: 32, castTime: 0.28, knockback: 6.6, effect: 'armorBreak', vfxType: 'dragon', projectileSpeed: 0, animType: 'slash', cameraHint: 'impact' },
  { slot: 24, group: 'core', archetypeName: 'Vạn Kiếm Quy Tông', category: 'aoe', castRange: 7.5, hitboxRadius: 6.8, damageMultiplier: 2.4, cooldown: 8.5, mpCost: 38, castTime: 0.3, knockback: 5.0, effect: 'none', vfxType: 'slash', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill' },
  { slot: 25, group: 'core', archetypeName: 'Mưa Thiên Thạch Diệt Thế', category: 'aoe', castRange: 13.5, hitboxRadius: 7.5, damageMultiplier: 2.65, cooldown: 11.0, mpCost: 48, castTime: 0.4, knockback: 7.0, effect: 'stun', vfxType: 'meteor', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill' },
  { slot: 26, group: 'core', archetypeName: 'Phá Giáp Xuyên Tâm', category: 'melee', castRange: 4.5, hitboxRadius: 3.2, damageMultiplier: 1.95, cooldown: 5.8, mpCost: 24, castTime: 0.22, knockback: 4.6, effect: 'armorBreak', vfxType: 'shockwave', projectileSpeed: 0, animType: 'slide', cameraHint: 'tracking' },
  { slot: 27, group: 'core', archetypeName: 'Lăng Không Trảm', category: 'mobility', castRange: 9.5, hitboxRadius: 4.8, damageMultiplier: 2.1, cooldown: 6.5, mpCost: 26, castTime: 0.46, knockback: 6.2, effect: 'airborne', vfxType: 'shockwave', projectileSpeed: 0, animType: 'flyDive', cameraHint: 'skill' },
  { slot: 28, group: 'core', archetypeName: 'Hàn Băng Cấm Địa', category: 'aoe', castRange: 9.0, hitboxRadius: 5.6, damageMultiplier: 1.65, cooldown: 8.0, mpCost: 30, castTime: 0.22, knockback: 1.5, effect: 'stun', vfxType: 'ice', projectileSpeed: 0, animType: 'cast' },
  { slot: 29, group: 'core', archetypeName: 'Cực Quang Thánh Trận', category: 'aoe', castRange: 9.0, hitboxRadius: 7.6, damageMultiplier: 2.75, cooldown: 12.0, mpCost: 52, castTime: 0.42, knockback: 8.0, effect: 'armorBreak', vfxType: 'lightning', projectileSpeed: 0, animType: 'pillar', cameraHint: 'skill' },
  { slot: 30, group: 'core', archetypeName: 'Tuyệt Kỹ Tối Thượng', category: 'ultimate', castRange: 11.0, hitboxRadius: 9.5, damageMultiplier: 3.6, cooldown: 16.0, mpCost: 68, castTime: 0.55, knockback: 10.2, effect: 'stun', vfxType: 'dragon', projectileSpeed: 0, animType: 'cast', cameraHint: 'ultimate' },
];

export const SKILL_ARCHETYPES_SUPERNATURAL_30: SkillArchetype[] = [
  // NHÓM 1 — NGUYÊN TỐ (31–36)
  { slot: 31, group: 'elemental', archetypeName: 'Thiên Thạch Giáng Lâm', category: 'aoe', castRange: 15.0, hitboxRadius: 8.2, damageMultiplier: 2.95, cooldown: 10.5, mpCost: 46, castTime: 0.42, knockback: 8.2, effect: 'stun', vfxType: 'meteor', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill', supernaturalKey: 'meteor_fall' },
  { slot: 32, group: 'elemental', archetypeName: 'Băng Long', category: 'aoe', castRange: 12.5, hitboxRadius: 6.4, damageMultiplier: 2.55, cooldown: 8.5, mpCost: 38, castTime: 0.34, knockback: 5.5, effect: 'slow', vfxType: 'ice', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill', supernaturalKey: 'ice_dragon' },
  { slot: 33, group: 'elemental', archetypeName: 'Sấm Sét Thiên Đình', category: 'aoe', castRange: 14.0, hitboxRadius: 7.0, damageMultiplier: 2.7, cooldown: 9.0, mpCost: 42, castTime: 0.32, knockback: 4.8, effect: 'stun', vfxType: 'lightning', projectileSpeed: 0, animType: 'pillar', cameraHint: 'skill', supernaturalKey: 'heaven_thunder' },
  { slot: 34, group: 'elemental', archetypeName: 'Cuồng Phong', category: 'aoe', castRange: 11.0, hitboxRadius: 6.8, damageMultiplier: 2.35, cooldown: 7.8, mpCost: 34, castTime: 0.28, knockback: 7.6, effect: 'airborne', vfxType: 'tornado', projectileSpeed: 0, animType: 'vortex', cameraHint: 'skill', supernaturalKey: 'tempest_tornado' },
  { slot: 35, group: 'elemental', archetypeName: 'Dung Nham Địa Ngục', category: 'aoe', castRange: 10.5, hitboxRadius: 7.4, damageMultiplier: 2.85, cooldown: 9.8, mpCost: 44, castTime: 0.38, knockback: 6.8, effect: 'armorBreak', vfxType: 'lava', projectileSpeed: 0, animType: 'pillar', cameraHint: 'impact', supernaturalKey: 'hell_lava' },
  { slot: 36, group: 'elemental', archetypeName: 'Thủy Long', category: 'ranged', castRange: 14.5, hitboxRadius: 5.8, damageMultiplier: 2.5, cooldown: 8.2, mpCost: 36, castTime: 0.3, knockback: 8.4, effect: 'slow', vfxType: 'water', projectileSpeed: 0, animType: 'cast', cameraHint: 'tracking', supernaturalKey: 'water_dragon' },

  // NHÓM 2 — KHÔNG GIAN & THỜI GIAN (37–42)
  { slot: 37, group: 'spacetime', archetypeName: 'Phân Thân Ảo Ảnh', category: 'summon', castRange: 9.0, hitboxRadius: 4.6, damageMultiplier: 2.1, cooldown: 11.5, mpCost: 42, castTime: 0.22, knockback: 3.4, effect: 'summon', vfxType: 'void', projectileSpeed: 0, animType: 'teleport', cameraHint: 'skill', supernaturalKey: 'mirage_clones' },
  { slot: 38, group: 'spacetime', archetypeName: 'Cổng Không Gian', category: 'mobility', castRange: 17.5, hitboxRadius: 5.2, damageMultiplier: 2.4, cooldown: 9.5, mpCost: 36, castTime: 0.24, knockback: 6.0, effect: 'teleport', vfxType: 'portal', projectileSpeed: 0, animType: 'teleport', cameraHint: 'skill', supernaturalKey: 'space_portal' },
  { slot: 39, group: 'spacetime', archetypeName: 'Đóng Băng Thời Gian', category: 'aoe', castRange: 10.0, hitboxRadius: 9.5, damageMultiplier: 2.2, cooldown: 13.5, mpCost: 52, castTime: 0.32, knockback: 1.2, effect: 'timeFreeze', vfxType: 'portal', projectileSpeed: 0, animType: 'cast', cameraHint: 'wide', supernaturalKey: 'time_freeze' },
  { slot: 40, group: 'spacetime', archetypeName: 'Trọng Lực Đảo Chiều', category: 'aoe', castRange: 10.5, hitboxRadius: 8.0, damageMultiplier: 2.65, cooldown: 11.0, mpCost: 45, castTime: 0.35, knockback: 3.5, effect: 'reverseGravity', vfxType: 'void', projectileSpeed: 0, animType: 'cast', cameraHint: 'lowAngle', supernaturalKey: 'reverse_gravity' },
  { slot: 41, group: 'spacetime', archetypeName: 'Bóng Ma Tốc Độ', category: 'mobility', castRange: 13.0, hitboxRadius: 4.2, damageMultiplier: 2.3, cooldown: 7.2, mpCost: 28, castTime: 0.14, knockback: 4.8, effect: 'teleport', vfxType: 'void', projectileSpeed: 0, animType: 'slide', cameraHint: 'tracking', supernaturalKey: 'speed_phantom' },
  { slot: 42, group: 'spacetime', archetypeName: 'Không Gian Vỡ Nát', category: 'aoe', castRange: 12.0, hitboxRadius: 8.6, damageMultiplier: 3.15, cooldown: 13.0, mpCost: 54, castTime: 0.42, knockback: 9.5, effect: 'armorBreak', vfxType: 'portal', projectileSpeed: 0, animType: 'cast', cameraHint: 'impact', supernaturalKey: 'space_shatter' },

  // NHÓM 3 — VÕ THUẬT & CẬN CHIẾN (43–48)
  { slot: 43, group: 'martial', archetypeName: 'Long Quyền', category: 'melee', castRange: 5.5, hitboxRadius: 4.4, damageMultiplier: 2.6, cooldown: 6.4, mpCost: 30, castTime: 0.24, knockback: 8.8, effect: 'stun', vfxType: 'dragon', projectileSpeed: 0, animType: 'slash', cameraHint: 'impact', supernaturalKey: 'dragon_fist' },
  { slot: 44, group: 'martial', archetypeName: 'Ảnh Cước', category: 'melee', castRange: 6.0, hitboxRadius: 4.0, damageMultiplier: 2.35, cooldown: 5.6, mpCost: 24, castTime: 0.18, knockback: 6.4, effect: 'airborne', vfxType: 'slash', projectileSpeed: 0, animType: 'kick', cameraHint: 'tracking', supernaturalKey: 'shadow_kick' },
  { slot: 45, group: 'martial', archetypeName: 'Thiên Hành Quyền', category: 'mobility', castRange: 11.0, hitboxRadius: 5.4, damageMultiplier: 2.85, cooldown: 8.0, mpCost: 36, castTime: 0.48, knockback: 8.0, effect: 'airborne', vfxType: 'shockwave', projectileSpeed: 0, animType: 'flyDive', cameraHint: 'skill', supernaturalKey: 'sky_dive_fist' },
  { slot: 46, group: 'martial', archetypeName: 'Phản Đòn Hoàn Hảo', category: 'defense', castRange: 5.5, hitboxRadius: 5.2, damageMultiplier: 2.75, cooldown: 7.5, mpCost: 26, castTime: 0.12, knockback: 8.5, effect: 'counter', vfxType: 'holy', projectileSpeed: 0, animType: 'counter', cameraHint: 'impact', supernaturalKey: 'perfect_counter' },
  { slot: 47, group: 'martial', archetypeName: 'Song Ảnh Trảm', category: 'melee', castRange: 6.8, hitboxRadius: 4.8, damageMultiplier: 2.7, cooldown: 6.8, mpCost: 32, castTime: 0.2, knockback: 5.2, effect: 'armorBreak', vfxType: 'slash', projectileSpeed: 0, isMultiHit: true, animType: 'flurry', cameraHint: 'closeup', supernaturalKey: 'twin_mirage_slash' },
  { slot: 48, group: 'martial', archetypeName: 'Chấn Địa Quyền', category: 'aoe', castRange: 6.5, hitboxRadius: 7.2, damageMultiplier: 2.9, cooldown: 8.8, mpCost: 38, castTime: 0.32, knockback: 9.6, effect: 'stun', vfxType: 'shockwave', projectileSpeed: 0, animType: 'pillar', cameraHint: 'impact', supernaturalKey: 'earthshaker_fist' },

  // NHÓM 4 — TRIỆU HỒI (49–54)
  { slot: 49, group: 'summon', archetypeName: 'Triệu Hồi Thiên Long', category: 'summon', castRange: 12.0, hitboxRadius: 6.0, damageMultiplier: 2.8, cooldown: 13.5, mpCost: 52, castTime: 0.4, knockback: 6.0, effect: 'summon', vfxType: 'dragon', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill', supernaturalKey: 'summon_sky_dragon' },
  { slot: 50, group: 'summon', archetypeName: 'Hộ Vệ Ánh Sáng', category: 'summon', castRange: 10.0, hitboxRadius: 5.2, damageMultiplier: 2.2, cooldown: 12.0, mpCost: 44, castTime: 0.34, knockback: 4.5, effect: 'shield', vfxType: 'holy', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill', supernaturalKey: 'summon_light_guardian' },
  { slot: 51, group: 'summon', archetypeName: 'Đội Quân Bóng Tối', category: 'summon', castRange: 11.0, hitboxRadius: 6.5, damageMultiplier: 2.65, cooldown: 14.0, mpCost: 50, castTime: 0.38, knockback: 4.8, effect: 'summon', vfxType: 'void', projectileSpeed: 0, animType: 'cast', cameraHint: 'wide', supernaturalKey: 'summon_shadow_legion' },
  { slot: 52, group: 'summon', archetypeName: 'Phượng Hoàng Lửa', category: 'summon', castRange: 14.0, hitboxRadius: 6.8, damageMultiplier: 2.95, cooldown: 13.0, mpCost: 48, castTime: 0.36, knockback: 6.6, effect: 'summon', vfxType: 'fire', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill', supernaturalKey: 'summon_fire_phoenix' },
  { slot: 53, group: 'summon', archetypeName: 'Thủ Hộ Thần Thú', category: 'summon', castRange: 10.5, hitboxRadius: 5.6, damageMultiplier: 2.45, cooldown: 12.5, mpCost: 46, castTime: 0.32, knockback: 5.8, effect: 'summon', vfxType: 'holy', projectileSpeed: 0, animType: 'cast', cameraHint: 'skill', supernaturalKey: 'summon_sacred_beast' },
  { slot: 54, group: 'summon', archetypeName: 'Vệ Tinh Năng Lượng', category: 'summon', castRange: 13.0, hitboxRadius: 5.0, damageMultiplier: 2.35, cooldown: 11.0, mpCost: 40, castTime: 0.25, knockback: 3.2, effect: 'summon', vfxType: 'beam', projectileSpeed: 0, animType: 'cast', cameraHint: 'orbit', supernaturalKey: 'energy_satellites' },

  // NHÓM 5 — TỐI THƯỢNG & BIẾN ĐỔI (55–60)
  { slot: 55, group: 'ultimate', archetypeName: 'Thần Hóa', category: 'ultimate', castRange: 10.0, hitboxRadius: 8.0, damageMultiplier: 3.2, cooldown: 18.0, mpCost: 60, castTime: 0.45, knockback: 8.5, effect: 'transform', vfxType: 'holy', projectileSpeed: 0, animType: 'transform', cameraHint: 'ultimate', supernaturalKey: 'god_ascension' },
  { slot: 56, group: 'ultimate', archetypeName: 'Cuồng Nộ Bất Diệt', category: 'ultimate', castRange: 9.0, hitboxRadius: 7.8, damageMultiplier: 3.35, cooldown: 17.5, mpCost: 58, castTime: 0.42, knockback: 9.0, effect: 'transform', vfxType: 'lava', projectileSpeed: 0, animType: 'transform', cameraHint: 'ultimate', supernaturalKey: 'undying_wrath' },
  { slot: 57, group: 'ultimate', archetypeName: 'Thiên Giới Giáng Lâm', category: 'ultimate', castRange: 14.0, hitboxRadius: 10.5, damageMultiplier: 3.85, cooldown: 19.0, mpCost: 72, castTime: 0.56, knockback: 10.5, effect: 'stun', vfxType: 'holy', projectileSpeed: 0, animType: 'pillar', cameraHint: 'ultimate', supernaturalKey: 'celestial_descent' },
  { slot: 58, group: 'ultimate', archetypeName: 'Hắc Ám Thức Tỉnh', category: 'ultimate', castRange: 11.0, hitboxRadius: 8.8, damageMultiplier: 3.6, cooldown: 18.0, mpCost: 66, castTime: 0.48, knockback: 9.2, effect: 'transform', vfxType: 'void', projectileSpeed: 0, animType: 'transform', cameraHint: 'ultimate', supernaturalKey: 'dark_awakening' },
  { slot: 59, group: 'ultimate', archetypeName: 'Vạn Kiếm Quy Tông', category: 'ultimate', castRange: 14.5, hitboxRadius: 10.2, damageMultiplier: 3.9, cooldown: 18.5, mpCost: 70, castTime: 0.52, knockback: 8.8, effect: 'armorBreak', vfxType: 'slash', projectileSpeed: 0, animType: 'cast', cameraHint: 'ultimate', supernaturalKey: 'ten_thousand_swords' },
  { slot: 60, group: 'ultimate', archetypeName: 'Hủy Diệt Thiên Hà', category: 'ultimate', castRange: 15.0, hitboxRadius: 12.0, damageMultiplier: 4.4, cooldown: 22.0, mpCost: 85, castTime: 0.65, knockback: 12.5, effect: 'stun', vfxType: 'galaxy', projectileSpeed: 0, animType: 'cast', cameraHint: 'ultimate', supernaturalKey: 'galaxy_annihilation' },
];

export const SKILL_ARCHETYPES_60: SkillArchetype[] = [
  ...SKILL_ARCHETYPES_30,
  ...SKILL_ARCHETYPES_SUPERNATURAL_30,
];

const CLASS_SKILL_PREFIX: Record<CharacterClass, string> = {
  'Kiếm khách': 'Thanh Phong',
  'Võ tăng': 'Kim Cương',
  'Sát thủ': 'U Minh',
  'Pháp sư': 'Tinh Tú',
  'Cung thủ': 'Thần Tiễn',
  'Xạ thủ': 'Lôi Hỏa',
  'Chiến binh': 'Thiết Huyết',
  'Long thần': 'Thái Cổ Long',
  'Ma kiếm': 'Huyết Ma',
  'Kiếm tiên': 'Thái Bạch',
  'Thiên sư': 'Ngũ Lôi',
  'Võ sĩ quyền cước': 'Bá Vương',
  'Chiến binh nguyên tố': 'Hỗn Nguyên',
  'Quái vật chiến đấu': 'Cuồng Thú',
  'Boss huyền thoại': 'Diệt Thế',
};

const SKILL_CACHE = new Map<string, SkillConfig[]>();

function buildSkillsForCharacter(char: CharacterDefinition): SkillConfig[] {
  const classPrefix = CLASS_SKILL_PREFIX[char.charClass];
  const colorNum = parseInt(char.auraColor.replace('#', ''), 16) || 0x38bdf8;
  return SKILL_ARCHETYPES_60.map((arch) => ({
    ...arch,
    id: `${char.id}-sk-${String(arch.slot).padStart(2, '0')}`,
    characterId: char.id,
    name:
      arch.slot === 1
        ? `${classPrefix} Trảm`
        : arch.slot === 30
          ? `Tuyệt Thế · ${classPrefix} Phá Thiên`
          : arch.slot > 30
            ? `${arch.archetypeName} · ${classPrefix}`
            : `${classPrefix} · ${arch.archetypeName}`,
    damageMultiplier: Number((arch.damageMultiplier * (0.96 + (char.index % 7) * 0.024)).toFixed(2)),
    colorHex: colorNum,
  }));
}

export function getCharacterSkills(characterId: string): SkillConfig[] {
  const cached = SKILL_CACHE.get(characterId);
  if (cached) return cached;
  const char = CHARACTER_BY_ID[characterId] || CHARACTER_DATABASE[0];
  const built = buildSkillsForCharacter(char);
  SKILL_CACHE.set(char.id, built);
  return built;
}
