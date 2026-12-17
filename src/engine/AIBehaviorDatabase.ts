import { CharacterClass } from './ClassDatabase';

export type AIPersonalityId =
  | 'duelist_parry'
  | 'berserk_charger'
  | 'aerial_kiter'
  | 'void_ambusher'
  | 'guardian_protector'
  | 'summoner_controller'
  | 'chaos_adaptor';

export interface AIBehaviorProfile {
  id: AIPersonalityId;
  labelVi: string;
  dodgeReactionChance: number;
  blockReactionChance: number;
  counterStrikeChance: number;
  kiteHpThreshold: number;
  burstSkillBias: number;
  allyAssistBias: number;
  aerialEngagementBias: number;
}

export const AI_BEHAVIOR_PROFILES: Record<AIPersonalityId, AIBehaviorProfile> = {
  duelist_parry: {
    id: 'duelist_parry',
    labelVi: 'Kiếm Sư Phản Kích',
    dodgeReactionChance: 0.26,
    blockReactionChance: 0.22,
    counterStrikeChance: 0.72,
    kiteHpThreshold: 0.2,
    burstSkillBias: 0.58,
    allyAssistBias: 0.35,
    aerialEngagementBias: 0.45,
  },
  berserk_charger: {
    id: 'berserk_charger',
    labelVi: 'Cuồng Chiến Xung Phong',
    dodgeReactionChance: 0.14,
    blockReactionChance: 0.1,
    counterStrikeChance: 0.65,
    kiteHpThreshold: 0.1,
    burstSkillBias: 0.82,
    allyAssistBias: 0.2,
    aerialEngagementBias: 0.35,
  },
  aerial_kiter: {
    id: 'aerial_kiter',
    labelVi: 'Không Chiến Du Kích',
    dodgeReactionChance: 0.34,
    blockReactionChance: 0.08,
    counterStrikeChance: 0.42,
    kiteHpThreshold: 0.4,
    burstSkillBias: 0.65,
    allyAssistBias: 0.45,
    aerialEngagementBias: 0.85,
  },
  void_ambusher: {
    id: 'void_ambusher',
    labelVi: 'Ám Sát Thứ Nguyên',
    dodgeReactionChance: 0.38,
    blockReactionChance: 0.06,
    counterStrikeChance: 0.8,
    kiteHpThreshold: 0.32,
    burstSkillBias: 0.78,
    allyAssistBias: 0.22,
    aerialEngagementBias: 0.68,
  },
  guardian_protector: {
    id: 'guardian_protector',
    labelVi: 'Thánh Vệ Hộ Trợ',
    dodgeReactionChance: 0.15,
    blockReactionChance: 0.42,
    counterStrikeChance: 0.55,
    kiteHpThreshold: 0.15,
    burstSkillBias: 0.45,
    allyAssistBias: 0.88,
    aerialEngagementBias: 0.25,
  },
  summoner_controller: {
    id: 'summoner_controller',
    labelVi: 'Pháp Hoàng Khống Chế',
    dodgeReactionChance: 0.28,
    blockReactionChance: 0.16,
    counterStrikeChance: 0.4,
    kiteHpThreshold: 0.45,
    burstSkillBias: 0.7,
    allyAssistBias: 0.65,
    aerialEngagementBias: 0.52,
  },
  chaos_adaptor: {
    id: 'chaos_adaptor',
    labelVi: 'Hỗn Mang Biến Ảo',
    dodgeReactionChance: 0.32,
    blockReactionChance: 0.24,
    counterStrikeChance: 0.76,
    kiteHpThreshold: 0.28,
    burstSkillBias: 0.75,
    allyAssistBias: 0.5,
    aerialEngagementBias: 0.74,
  },
};

export const CLASS_AI_PERSONALITY: Record<CharacterClass, AIPersonalityId> = {
  'THIÊN KIẾM': 'duelist_parry',
  'HỎA LONG': 'berserk_charger',
  'BĂNG THẦN': 'summoner_controller',
  'LÔI ĐẾ': 'void_ambusher',
  'HẮC ÁM': 'void_ambusher',
  'THÁNH QUANG': 'guardian_protector',
  'CUỒNG THÚ': 'berserk_charger',
  'PHONG THẦN': 'aerial_kiter',
  'ĐỊA THẠCH': 'guardian_protector',
  'HUYẾT MA': 'duelist_parry',
  'KHÔNG GIAN': 'summoner_controller',
  'LINH HỒN': 'summoner_controller',
  'CƠ GIỚI': 'aerial_kiter',
  'ĐỘC VƯƠNG': 'void_ambusher',
  'HỖN MANG': 'chaos_adaptor',
};

export type BossAIArchetype =
  | 'apex_predator'
  | 'multihead_artillery'
  | 'calamity_caster'
  | 'frozen_sovereign'
  | 'seismic_juggernaut'
  | 'illusion_trickster'
  | 'seraph_duelist'
  | 'void_ambush_serpent'
  | 'blood_berserker'
  | 'primordial_architect';

export interface BossAIProfile {
  archetype: BossAIArchetype;
  aggression: number; // 0.5..1.0
  strafeTendency: number;
  guardChance: number;
  teleportChance: number;
  cloneChance: number;
  areaFreezeChance: number;
  minSkillIntervalSec: number;
  preferredPhase2Shift: string;
  preferredPhase3Shift: string;
}

export const BOSS_AI_PROFILES: Record<BossAIArchetype, BossAIProfile> = {
  apex_predator: {
    archetype: 'apex_predator',
    aggression: 0.92,
    strafeTendency: 0.65,
    guardChance: 0.12,
    teleportChance: 0.25,
    cloneChance: 0,
    areaFreezeChance: 0,
    minSkillIntervalSec: 3.4,
    preferredPhase2Shift: 'Tăng tốc phong bão & gầm chấn động',
    preferredPhase3Shift: 'Mở Lục Dực Thiên Quang càn quét liên hoàn',
  },
  multihead_artillery: {
    archetype: 'multihead_artillery',
    aggression: 0.88,
    strafeTendency: 0.35,
    guardChance: 0.15,
    teleportChance: 0.08,
    cloneChance: 0,
    areaFreezeChance: 0,
    minSkillIntervalSec: 2.8,
    preferredPhase2Shift: 'Tam đầu đồng loạt phun 3 luồng hỏa cầu khác biệt',
    preferredPhase3Shift: 'Địa ngục hỏa long liên kích toàn đấu trường',
  },
  calamity_caster: {
    archetype: 'calamity_caster',
    aggression: 0.9,
    strafeTendency: 0.48,
    guardChance: 0.18,
    teleportChance: 0.3,
    cloneChance: 0.15,
    areaFreezeChance: 0,
    minSkillIntervalSec: 3.0,
    preferredPhase2Shift: 'Bóng tối bao phủ bầu trời & triệu hồi thiên thạch đen',
    preferredPhase3Shift: 'Hắc Long Diệt Thế bộc phát vùng hủy diệt vĩnh hằng',
  },
  frozen_sovereign: {
    archetype: 'frozen_sovereign',
    aggression: 0.82,
    strafeTendency: 0.72,
    guardChance: 0.22,
    teleportChance: 0.2,
    cloneChance: 0,
    areaFreezeChance: 0.75,
    minSkillIntervalSec: 3.1,
    preferredPhase2Shift: 'Đóng băng mặt đất làm chậm toàn bộ mục tiêu',
    preferredPhase3Shift: 'Hồi sinh Phượng Hoàng Băng & bão tuyết tuyệt đối',
  },
  seismic_juggernaut: {
    archetype: 'seismic_juggernaut',
    aggression: 0.85,
    strafeTendency: 0.2,
    guardChance: 0.4,
    teleportChance: 0,
    cloneChance: 0,
    areaFreezeChance: 0,
    minSkillIntervalSec: 3.8,
    preferredPhase2Shift: 'Khiên thạch sơn phản sát thương & dậm vỡ địa tầng',
    preferredPhase3Shift: 'Núi lửa đá tảng sụp đổ liên hoàn quanh Titan',
  },
  illusion_trickster: {
    archetype: 'illusion_trickster',
    aggression: 0.84,
    strafeTendency: 0.82,
    guardChance: 0.16,
    teleportChance: 0.45,
    cloneChance: 0.85,
    areaFreezeChance: 0,
    minSkillIntervalSec: 2.9,
    preferredPhase2Shift: 'Phân tách 3 phân thân Cửu Vĩ tấn công đa hướng',
    preferredPhase3Shift: 'Mê hồn trận hồ ly & 9 đuôi phóng hỏa cầu mê hoặc',
  },
  seraph_duelist: {
    archetype: 'seraph_duelist',
    aggression: 0.94,
    strafeTendency: 0.68,
    guardChance: 0.3,
    teleportChance: 0.35,
    cloneChance: 0.2,
    areaFreezeChance: 0,
    minSkillIntervalSec: 2.7,
    preferredPhase2Shift: 'Triệu hồi Đại Kiếm Ánh Sáng Đen & phán quyết',
    preferredPhase3Shift: 'Sa ngã toàn diện, 6 cánh đen phóng mưa kiếm hắc ám',
  },
  void_ambush_serpent: {
    archetype: 'void_ambush_serpent',
    aggression: 0.91,
    strafeTendency: 0.78,
    guardChance: 0.1,
    teleportChance: 0.82,
    cloneChance: 0.2,
    areaFreezeChance: 0,
    minSkillIntervalSec: 2.6,
    preferredPhase2Shift: 'Xuyên khe nứt không gian phục kích sau lưng mục tiêu',
    preferredPhase3Shift: 'Vực thẳm hư không kéo toàn bộ chiến binh về tâm điểm',
  },
  blood_berserker: {
    archetype: 'blood_berserker',
    aggression: 0.98,
    strafeTendency: 0.32,
    guardChance: 0.14,
    teleportChance: 0.12,
    cloneChance: 0,
    areaFreezeChance: 0,
    minSkillIntervalSec: 2.5,
    preferredPhase2Shift: 'Cuồng nộ huyết chiến: tăng 45% tốc độ & sát thương',
    preferredPhase3Shift: 'Huyết Ngưu Bất Tử Xung Kích liên hoàn không nghỉ',
  },
  primordial_architect: {
    archetype: 'primordial_architect',
    aggression: 0.95,
    strafeTendency: 0.58,
    guardChance: 0.28,
    teleportChance: 0.45,
    cloneChance: 0.5,
    areaFreezeChance: 0.35,
    minSkillIntervalSec: 2.4,
    preferredPhase2Shift: 'Biến hình lần I: Mở vòng hỗn mang & triệu hồi thiên thạch',
    preferredPhase3Shift: 'Biến hình lần II: Cổ Thần Hỗn Mang thức tỉnh tối thượng',
  },
};
