import { ArmorStyle, BootStyle, HelmStyle, VoiceProfile, WeaponStyle } from '../types/game';

export type CharacterClass =
  | 'Kiếm khách'
  | 'Võ tăng'
  | 'Sát thủ'
  | 'Pháp sư'
  | 'Cung thủ'
  | 'Xạ thủ'
  | 'Chiến binh'
  | 'Long thần'
  | 'Ma kiếm'
  | 'Kiếm tiên'
  | 'Thiên sư'
  | 'Võ sĩ quyền cước'
  | 'Chiến binh nguyên tố'
  | 'Quái vật chiến đấu'
  | 'Boss huyền thoại';

export type CombatStyle = 'melee' | 'assassin' | 'ranged' | 'magic' | 'juggernaut';

export type ExtendedWeaponStyle =
  | WeaponStyle
  | 'daggers'
  | 'bow'
  | 'rifle'
  | 'gauntlets'
  | 'greatsword';

export type BackAccessoryStyle = 'none' | 'wings' | 'swords' | 'halo';

export interface CharacterCameraPreset {
  yawOffset: number;
  pitch: number;
  dist: number;
  fov: number;
  orbitSpeed: number;
  label: string;
}

export interface CharacterDefinition {
  id: string;
  index: number;
  name: string;
  title: string;
  charClass: CharacterClass;
  sect: string;
  combatStyle: CombatStyle;
  preferredRange: number;
  maxHp: number;
  maxMp: number;
  attackPower: number;
  defense: number;
  moveSpeed: number;
  critChance: number;
  scale: number;
  helm: HelmStyle;
  armor: ArmorStyle;
  weapon: ExtendedWeaponStyle;
  boots: BootStyle;
  capeEnabled: boolean;
  backAccessory: BackAccessoryStyle;
  primaryColor: string;
  accentColor: string;
  auraColor: string;
  skinColor: string;
  signatureTag: string;
  voiceProfile: VoiceProfile;
  regenRate: number;
  camPreset: CharacterCameraPreset;
}

interface ClassTemplate {
  charClass: CharacterClass;
  sect: string;
  combatStyle: CombatStyle;
  preferredRange: number;
  baseHp: number;
  baseMp: number;
  baseAtk: number;
  baseDef: number;
  baseSpeed: number;
  crit: number;
  scale: number;
  weapons: ExtendedWeaponStyle[];
  helms: HelmStyle[];
  armors: ArmorStyle[];
  boots: BootStyle[];
  cape: boolean;
  backStyles: BackAccessoryStyle[];
  palettes: [string, string, string][];
  prefixes: string[];
  middles: string[];
  roots: string[];
  camBasePitch: number;
  camBaseDist: number;
  camBaseFov: number;
}

const CAMERA_STYLE_LABELS = [
  'Góc Thấp Uy Nghi',
  'Xoay Ngang Điện Ảnh',
  'Cận Cảnh Vai Chiến',
  'Toàn Cảnh Chiến Thuật',
  'Góc Chếch Huyền Ảo',
  'Quét Vòng Tốc Độ',
];

const CLASS_TEMPLATES: ClassTemplate[] = [
  {
    charClass: 'Kiếm khách',
    sect: 'Thanh Phong Kiếm Tông',
    combatStyle: 'melee',
    preferredRange: 3.2,
    baseHp: 285,
    baseMp: 155,
    baseAtk: 35,
    baseDef: 14,
    baseSpeed: 9.8,
    crit: 0.25,
    scale: 1.02,
    weapons: ['katana', 'runeblade'],
    helms: ['hair', 'circlet', 'knight'],
    armors: ['vanguard', 'battlemage'],
    boots: ['strider', 'plate'],
    cape: true,
    backStyles: ['swords', 'none', 'wings'],
    palettes: [
      ['#2563eb', '#38bdf8', '#7dd3fc'],
      ['#0f766e', '#2dd4bf', '#5eead4'],
      ['#1e293b', '#f8fafc', '#94a3b8'],
      ['#1d4ed8', '#facc15', '#60a5fa'],
    ],
    prefixes: ['Thanh Phong', 'Cô Độc', 'Lãng Tử', 'Tuyết Ảnh', 'Phi Vân', 'Hàn Băng', 'Trường Phong', 'Bạch Y', 'Vân Hải', 'Lăng Sương'],
    middles: ['Thiên', 'Vô', 'Ngọc', 'Kiếm', 'Phong', 'Tuyết', 'Ảnh', 'Long', 'Huyền', 'Linh'],
    roots: ['Kiếm Tâm', 'Vô Ngân', 'Lăng Tiêu', 'Dạ Vũ', 'Thiên Nhai', 'Vân Du', 'Hạo Thiên', 'Nhất Kiếm', 'Phi Vũ', 'Trường Ca'],
    camBasePitch: 0.34,
    camBaseDist: 9.8,
    camBaseFov: 56,
  },
  {
    charClass: 'Võ tăng',
    sect: 'Kim Cương Thiền Tự',
    combatStyle: 'melee',
    preferredRange: 2.7,
    baseHp: 360,
    baseMp: 135,
    baseAtk: 31,
    baseDef: 23,
    baseSpeed: 9.3,
    crit: 0.19,
    scale: 1.06,
    weapons: ['gauntlets', 'halberd'],
    helms: ['hair', 'circlet'],
    armors: ['paladin', 'vanguard'],
    boots: ['strider', 'plate'],
    cape: false,
    backStyles: ['halo', 'none'],
    palettes: [
      ['#d97706', '#fde047', '#f59e0b'],
      ['#b45309', '#fbbf24', '#fef08a'],
      ['#78350f', '#f97316', '#fdba74'],
      ['#9a3412', '#fde68a', '#fbbf24'],
    ],
    prefixes: ['Kim Cương', 'Bất Động', 'La Hán', 'Phật Quang', 'Thiên Long', 'Vô Tướng', 'Đạt Ma', 'Hàng Ma', 'Vạn Phật', 'Chân Tâm'],
    middles: ['Thiền', 'Kim', 'Pháp', 'Minh', 'Tịnh', 'Huyền', 'Bát', 'Phật', 'Vô', 'Trí'],
    roots: ['Minh Vương', 'Thiền Sư', 'Huyền Không', 'Chân Như', 'Bồ Đề', 'Phá Giới', 'Tịnh Tâm', 'Kim Thân', 'Tôn Giả', 'Đại Sư'],
    camBasePitch: 0.3,
    camBaseDist: 10.2,
    camBaseFov: 54,
  },
  {
    charClass: 'Sát thủ',
    sect: 'U Minh Ám Điện',
    combatStyle: 'assassin',
    preferredRange: 2.8,
    baseHp: 230,
    baseMp: 170,
    baseAtk: 43,
    baseDef: 10,
    baseSpeed: 11.5,
    crit: 0.37,
    scale: 0.98,
    weapons: ['daggers', 'katana'],
    helms: ['hood', 'hair'],
    armors: ['battlemage', 'reaver'],
    boots: ['strider'],
    cape: true,
    backStyles: ['wings', 'swords', 'none'],
    palettes: [
      ['#1e1b4b', '#a855f7', '#c084fc'],
      ['#18181b', '#ef4444', '#f87171'],
      ['#064e3b', '#10b981', '#34d399'],
      ['#311042', '#ec4899', '#f472b6'],
    ],
    prefixes: ['U Ảnh', 'Dạ Sát', 'Huyết Nhẫn', 'Vô Hình', 'Đoạt Mệnh', 'Tử Thần', 'Ám Dạ', 'Lệ Quỷ', 'Hắc Dạ', 'Ảnh Sát'],
    middles: ['Ám', 'Huyết', 'Vô', 'Dạ', 'Lôi', 'Tử', 'Ma', 'Đoạt', 'Ảnh', 'Tuyệt'],
    roots: ['Lôi Ảnh', 'Tuyệt Mệnh', 'Tàn Phong', 'Hắc Vũ', 'Khô Lâu', 'Dạ Xoa', 'Ẩn Sát', 'Vô Ảnh', 'Huyết Kiếm', 'Tử Linh'],
    camBasePitch: 0.28,
    camBaseDist: 8.6,
    camBaseFov: 62,
  },
  {
    charClass: 'Pháp sư',
    sect: 'Tinh Tú Pháp Tháp',
    combatStyle: 'magic',
    preferredRange: 10.8,
    baseHp: 220,
    baseMp: 245,
    baseAtk: 41,
    baseDef: 9,
    baseSpeed: 8.9,
    crit: 0.26,
    scale: 1.0,
    weapons: ['voidstaff'],
    helms: ['circlet', 'hood', 'valkyrie'],
    armors: ['battlemage', 'paladin'],
    boots: ['arcane'],
    cape: true,
    backStyles: ['halo', 'wings'],
    palettes: [
      ['#312e81', '#38bdf8', '#818cf8'],
      ['#581c87', '#e879f9', '#c084fc'],
      ['#7c2d12', '#fb923c', '#f97316'],
      ['#0f172a', '#22d3ee', '#67e8f9'],
    ],
    prefixes: ['Tinh Tú', 'Huyễn Ảnh', 'Nguyên Sơ', 'Thiên Huyền', 'Tử Vi', 'Hỏa Diệm', 'Băng Tâm', 'Thái Hư', 'Ngân Hà', 'Vĩnh Hằng'],
    middles: ['Ma', 'Tinh', 'Huyễn', 'Thần', 'Linh', 'Hỏa', 'Băng', 'Lôi', 'Tử', 'Hư'],
    roots: ['Pháp Hoàng', 'Ma Đạo', 'Minh Nguyệt', 'Linh Uyên', 'Thần Khải', 'Thái Hư', 'Ngân Hà', 'Pháp Tôn', 'Tinh Linh', 'Thiên Cơ'],
    camBasePitch: 0.46,
    camBaseDist: 11.8,
    camBaseFov: 58,
  },
  {
    charClass: 'Cung thủ',
    sect: 'Thần Tiễn Lâm Uyển',
    combatStyle: 'ranged',
    preferredRange: 11.8,
    baseHp: 235,
    baseMp: 175,
    baseAtk: 38,
    baseDef: 11,
    baseSpeed: 10.5,
    crit: 0.33,
    scale: 0.99,
    weapons: ['bow'],
    helms: ['hood', 'valkyrie', 'hair'],
    armors: ['battlemage', 'vanguard'],
    boots: ['strider'],
    cape: true,
    backStyles: ['wings', 'none'],
    palettes: [
      ['#15803d', '#86efac', '#22c55e'],
      ['#0369a1', '#7dd3fc', '#38bdf8'],
      ['#9a3412', '#fdba74', '#f97316'],
      ['#4d7c0f', '#bef264', '#84cc16'],
    ],
    prefixes: ['Thần Tiễn', 'Truy Phong', 'Lục Lâm', 'Bách Bộ', 'Linh Vũ', 'Xuyên Vân', 'Ưng Nhãn', 'Thanh Loan', 'Phong Vũ', 'Nguyệt Ảnh'],
    middles: ['Linh', 'Phong', 'Vũ', 'Nguyệt', 'Thanh', 'Tinh', 'Thần', 'Vân', 'Bạch', 'Tuyết'],
    roots: ['Xạ Thần', 'Thanh Loan', 'Bạch Vũ', 'Linh Phong', 'Hạ Nguyệt', 'Tinh Tiễn', 'Phong Hành', 'Xuyên Tâm', 'Thần Cung', 'Ảnh Tiễn'],
    camBasePitch: 0.38,
    camBaseDist: 10.5,
    camBaseFov: 57,
  },
  {
    charClass: 'Xạ thủ',
    sect: 'Cơ Giáp Pháo Binh',
    combatStyle: 'ranged',
    preferredRange: 12.2,
    baseHp: 250,
    baseMp: 170,
    baseAtk: 40,
    baseDef: 13,
    baseSpeed: 9.9,
    crit: 0.29,
    scale: 1.02,
    weapons: ['rifle'],
    helms: ['knight', 'hair', 'circlet'],
    armors: ['vanguard', 'reaver'],
    boots: ['plate', 'strider'],
    cape: false,
    backStyles: ['wings', 'halo', 'none'],
    palettes: [
      ['#334155', '#38bdf8', '#0ea5e9'],
      ['#451a03', '#f59e0b', '#fbbf24'],
      ['#1e293b', '#f43f5e', '#fb7185'],
      ['#0f172a', '#2dd4bf', '#14b8a6'],
    ],
    prefixes: ['Hỏa Lực', 'Thiên Cơ', 'Thiết Giáp', 'Pháo Ảnh', 'Lôi Hỏa', 'Cực Quang', 'Bạo Liệt', 'Tinh Vân', 'Tử Quang', 'Thần Pháo'],
    middles: ['Thiết', 'Quang', 'Lôi', 'Hỏa', 'Cơ', 'Bạo', 'Vũ', 'Chiến', 'Thiên', 'Tốc'],
    roots: ['Xạ Thủ', 'Chiến Cơ', 'Thần Súng', 'Phá Giáp', 'Quang Vũ', 'Thiết Hồn', 'Pháo Vương', 'Cực Tốc', 'Lôi Đạn', 'Tinh Kích'],
    camBasePitch: 0.32,
    camBaseDist: 9.4,
    camBaseFov: 60,
  },
  {
    charClass: 'Chiến binh',
    sect: 'Thiết Huyết Quân Đoàn',
    combatStyle: 'melee',
    preferredRange: 3.4,
    baseHp: 385,
    baseMp: 130,
    baseAtk: 36,
    baseDef: 24,
    baseSpeed: 9.0,
    crit: 0.2,
    scale: 1.1,
    weapons: ['greatsword', 'halberd', 'runeblade'],
    helms: ['knight', 'valkyrie'],
    armors: ['vanguard', 'paladin', 'reaver'],
    boots: ['plate'],
    cape: true,
    backStyles: ['wings', 'none'],
    palettes: [
      ['#1d4ed8', '#f59e0b', '#60a5fa'],
      ['#7f1d1d', '#fbbf24', '#ef4444'],
      ['#475569', '#e2e8f0', '#94a3b8'],
      ['#1e3a8a', '#38bdf8', '#93c5fd'],
    ],
    prefixes: ['Thiết Huyết', 'Bất Khuất', 'Trấn Quốc', 'Cuồng Chiến', 'Bá Đạo', 'Hộ Vệ', 'Thiên Quân', 'Sắt Máu', 'Vô Địch', 'Hoàng Gia'],
    middles: ['Thiết', 'Chiến', 'Bá', 'Hùng', 'Uy', 'Thần', 'Cương', 'Long', 'Dũng', 'Huyết'],
    roots: ['Nguyên Soái', 'Chiến Thần', 'Dũng Sĩ', 'Bá Vương', 'Thiết Vệ', 'Phá Trận', 'Hộ Quốc', 'Tướng Quân', 'Thống Lĩnh', 'Khải Hoàn'],
    camBasePitch: 0.29,
    camBaseDist: 10.6,
    camBaseFov: 55,
  },
  {
    charClass: 'Long thần',
    sect: 'Cửu Thiên Long Tộc',
    combatStyle: 'juggernaut',
    preferredRange: 3.6,
    baseHp: 425,
    baseMp: 195,
    baseAtk: 44,
    baseDef: 23,
    baseSpeed: 9.8,
    crit: 0.28,
    scale: 1.16,
    weapons: ['halberd', 'greatsword', 'gauntlets'],
    helms: ['valkyrie', 'knight', 'circlet'],
    armors: ['paladin', 'reaver'],
    boots: ['plate', 'arcane'],
    cape: true,
    backStyles: ['wings', 'halo'],
    palettes: [
      ['#b45309', '#fde047', '#f59e0b'],
      ['#991b1b', '#fb923c', '#ef4444'],
      ['#0e7490', '#67e8f9', '#22d3ee'],
      ['#4c1d95', '#facc15', '#c084fc'],
    ],
    prefixes: ['Cửu Thiên', 'Chân Long', 'Thái Cổ', 'Viêm Long', 'Thanh Long', 'Hoàng Kim', 'Thương Long', 'Hắc Long', 'Bạch Long', 'Thần Long'],
    middles: ['Long', 'Thần', 'Thiên', 'Hoàng', 'Vũ', 'Ngao', 'Lôi', 'Viêm', 'Cửu', 'Tôn'],
    roots: ['Long Thần', 'Long Hoàng', 'Ngao Thiên', 'Long Đế', 'Long Tôn', 'Ngự Long', 'Chiến Long', 'Thánh Long', 'Phá Thiên', 'Vạn Cổ'],
    camBasePitch: 0.26,
    camBaseDist: 11.4,
    camBaseFov: 58,
  },
  {
    charClass: 'Ma kiếm',
    sect: 'Huyết Nguyệt Ma Tông',
    combatStyle: 'melee',
    preferredRange: 3.4,
    baseHp: 320,
    baseMp: 190,
    baseAtk: 45,
    baseDef: 16,
    baseSpeed: 10.1,
    crit: 0.31,
    scale: 1.06,
    weapons: ['greatsword', 'runeblade', 'katana'],
    helms: ['hood', 'knight', 'hair'],
    armors: ['reaver'],
    boots: ['plate', 'strider'],
    cape: true,
    backStyles: ['wings', 'swords'],
    palettes: [
      ['#3b0764', '#f43f5e', '#e11d48'],
      ['#18181b', '#dc2626', '#ef4444'],
      ['#1e1b4b', '#c084fc', '#9333ea'],
      ['#450a0a', '#fb7185', '#f43f5e'],
    ],
    prefixes: ['Huyết Nguyệt', 'Ma Thần', 'Tu La', 'Hắc Ám', 'Thôn Thiên', 'Hủy Diệt', 'Tà Kiếm', 'Cuồng Ma', 'Địa Ngục', 'Vô Tận'],
    middles: ['Ma', 'Huyết', 'Tà', 'Ám', 'Tu La', 'Diệt', 'Hắc', 'Cuồng', 'Quỷ', 'Sát'],
    roots: ['Ma Quân', 'Cuồng Ma', 'Ám Vương', 'Huyết Sát', 'Vô Đạo', 'Ma Tôn', 'Tà Thần', 'Ma Kiếm', 'Diệt Thế', 'Hồn Đế'],
    camBasePitch: 0.31,
    camBaseDist: 10.0,
    camBaseFov: 60,
  },
  {
    charClass: 'Kiếm tiên',
    sect: 'Côn Lôn Kiếm Các',
    combatStyle: 'magic',
    preferredRange: 8.8,
    baseHp: 275,
    baseMp: 230,
    baseAtk: 42,
    baseDef: 15,
    baseSpeed: 10.4,
    crit: 0.29,
    scale: 1.02,
    weapons: ['runeblade', 'katana'],
    helms: ['circlet', 'valkyrie', 'hair'],
    armors: ['paladin', 'battlemage'],
    boots: ['arcane', 'strider'],
    cape: true,
    backStyles: ['swords', 'halo'],
    palettes: [
      ['#e2e8f0', '#38bdf8', '#7dd3fc'],
      ['#0284c7', '#fde047', '#38bdf8'],
      ['#4c1d95', '#a78bfa', '#c4b5fd'],
      ['#0f766e', '#a7f3d0', '#2dd4bf'],
    ],
    prefixes: ['Côn Lôn', 'Bạch Ngọc', 'Thái Bạch', 'Ngự Kiếm', 'Tiên Phong', 'Hạo Nhiên', 'Thanh Liên', 'Tử Tiêu', 'Linh Tiêu', 'Vạn Kiếm'],
    middles: ['Tiên', 'Ngọc', 'Kiếm', 'Huyền', 'Thanh', 'Vân', 'Thái', 'Linh', 'Hạo', 'Bạch'],
    roots: ['Kiếm Tiên', 'Chân Nhân', 'Tiên Tôn', 'Kiếm Thánh', 'Huyền Tôn', 'Tử Tiêu', 'Kiếm Đế', 'Phi Tiên', 'Thánh Tử', 'Vân Tôn'],
    camBasePitch: 0.42,
    camBaseDist: 11.2,
    camBaseFov: 56,
  },
  {
    charClass: 'Thiên sư',
    sect: 'Đạo Môn Thiên Phủ',
    combatStyle: 'magic',
    preferredRange: 10.4,
    baseHp: 260,
    baseMp: 255,
    baseAtk: 40,
    baseDef: 14,
    baseSpeed: 9.5,
    crit: 0.26,
    scale: 1.01,
    weapons: ['voidstaff', 'runeblade'],
    helms: ['circlet', 'hood'],
    armors: ['battlemage', 'paladin'],
    boots: ['arcane'],
    cape: true,
    backStyles: ['halo', 'swords'],
    palettes: [
      ['#f59e0b', '#38bdf8', '#fde047'],
      ['#1e3a8a', '#fbbf24', '#60a5fa'],
      ['#0f766e', '#fde047', '#2dd4bf'],
      ['#78350f', '#facc15', '#fb923c'],
    ],
    prefixes: ['Thái Ất', 'Lôi Đình', 'Bát Quái', 'Ngũ Lôi', 'Huyền Môn', 'Chân Võ', 'Thái Cực', 'Thần Tiêu', 'Đạo Tổ', 'Tử Vi'],
    middles: ['Đạo', 'Lôi', 'Huyền', 'Chân', 'Thiên', 'Linh', 'Bát', 'Thái', 'Ngũ', 'Vô'],
    roots: ['Thiên Sư', 'Đạo Tôn', 'Pháp Sư', 'Huyền Tử', 'Linh Bảo', 'Thái Thanh', 'Chân Quân', 'Đạo Hoàng', 'Lôi Sư', 'Thánh Sư'],
    camBasePitch: 0.44,
    camBaseDist: 11.6,
    camBaseFov: 56,
  },
  {
    charClass: 'Võ sĩ quyền cước',
    sect: 'Cực Quyền Võ Quán',
    combatStyle: 'melee',
    preferredRange: 2.5,
    baseHp: 325,
    baseMp: 150,
    baseAtk: 39,
    baseDef: 18,
    baseSpeed: 11.1,
    crit: 0.3,
    scale: 1.04,
    weapons: ['gauntlets'],
    helms: ['hair', 'circlet'],
    armors: ['vanguard', 'reaver'],
    boots: ['strider'],
    cape: false,
    backStyles: ['halo', 'none'],
    palettes: [
      ['#dc2626', '#fbbf24', '#f97316'],
      ['#0284c7', '#e2e8f0', '#38bdf8'],
      ['#27272a', '#22c55e', '#4ade80'],
      ['#9a3412', '#fde047', '#fb923c'],
    ],
    prefixes: ['Bá Quyền', 'Cuồng Phong', 'Liệt Hỏa', 'Cực Hạn', 'Toái Thạch', 'Thiết Quyền', 'Long Quyền', 'Phá Thiên', 'Vô Ảnh', 'Thần Cước'],
    middles: ['Quyền', 'Cước', 'Thiết', 'Bá', 'Cực', 'Cuồng', 'Phong', 'Liệt', 'Thần', 'Vô'],
    roots: ['Võ Thánh', 'Quyền Vương', 'Quyền Hoàng', 'Vô Song', 'Sư Vương', 'Chiến Hồn', 'Võ Đế', 'Võ Tôn', 'Phá Quân', 'Hùng Bá'],
    camBasePitch: 0.28,
    camBaseDist: 8.8,
    camBaseFov: 60,
  },
  {
    charClass: 'Chiến binh nguyên tố',
    sect: 'Ngũ Hành Thần Điện',
    combatStyle: 'melee',
    preferredRange: 4.6,
    baseHp: 340,
    baseMp: 200,
    baseAtk: 39,
    baseDef: 19,
    baseSpeed: 9.9,
    crit: 0.27,
    scale: 1.07,
    weapons: ['runeblade', 'halberd', 'gauntlets'],
    helms: ['valkyrie', 'knight', 'circlet'],
    armors: ['paladin', 'vanguard'],
    boots: ['arcane', 'plate'],
    cape: true,
    backStyles: ['wings', 'halo'],
    palettes: [
      ['#ea580c', '#fde047', '#fb923c'],
      ['#0284c7', '#a5f3fc', '#38bdf8'],
      ['#6d28d9', '#f0abfc', '#a855f7'],
      ['#15803d', '#86efac', '#4ade80'],
    ],
    prefixes: ['Liệt Diễm', 'Cực Hàn', 'Cuồng Lôi', 'Phong Bạo', 'Tinh Thạch', 'Hỗn Nguyên', 'Ngũ Hành', 'Hỏa Băng', 'Thiên Lôi', 'Quang Minh'],
    middles: ['Nguyên', 'Diễm', 'Hàn', 'Lôi', 'Phong', 'Tinh', 'Quang', 'Thần', 'Ngũ', 'Hỗn'],
    roots: ['Hộ Vệ', 'Chiến Tướng', 'Nguyên Tôn', 'Sứ Giả', 'Thủ Hộ', 'Khải Hoàn', 'Thần Sứ', 'Chiến Thần', 'Chúa Tể', 'Vệ Thần'],
    camBasePitch: 0.36,
    camBaseDist: 10.4,
    camBaseFov: 57,
  },
  {
    charClass: 'Quái vật chiến đấu',
    sect: 'Vực Thẳm Ma Thú',
    combatStyle: 'juggernaut',
    preferredRange: 3.5,
    baseHp: 400,
    baseMp: 145,
    baseAtk: 37,
    baseDef: 21,
    baseSpeed: 8.9,
    crit: 0.21,
    scale: 1.18,
    weapons: ['gauntlets', 'greatsword', 'halberd'],
    helms: ['knight', 'hood'],
    armors: ['reaver'],
    boots: ['plate'],
    cape: false,
    backStyles: ['wings', 'none'],
    palettes: [
      ['#3f3f46', '#f97316', '#ef4444'],
      ['#14532d', '#a3e635', '#22c55e'],
      ['#450a0a', '#fb7185', '#dc2626'],
      ['#2e1065', '#c084fc', '#a855f7'],
    ],
    prefixes: ['Hắc Diện', 'Cuồng Bạo', 'Địa Ngục', 'Thiết Giáp', 'U Linh', 'Băng Ma', 'Huyết Nhai', 'Vực Thẳm', 'Cuồng Nộ', 'Dị Chủng'],
    middles: ['Ma', 'Hung', 'Quỷ', 'Bạo', 'Hắc', 'Cuồng', 'Độc', 'Thú', 'Ác', 'Địa'],
    roots: ['Cự Ma', 'Ma Thú', 'Hộ Pháp', 'Quỷ Tướng', 'Hung Thú', 'Ác Linh', 'Ma Vương', 'Quái Vương', 'Bạo Thú', 'Huyết Quỷ'],
    camBasePitch: 0.27,
    camBaseDist: 11.0,
    camBaseFov: 58,
  },
  {
    charClass: 'Boss huyền thoại',
    sect: 'Chúa Tể Hỗn Mang',
    combatStyle: 'juggernaut',
    preferredRange: 4.5,
    baseHp: 580,
    baseMp: 270,
    baseAtk: 49,
    baseDef: 27,
    baseSpeed: 9.4,
    crit: 0.31,
    scale: 1.3,
    weapons: ['greatsword', 'halberd', 'voidstaff'],
    helms: ['valkyrie', 'knight'],
    armors: ['reaver', 'paladin'],
    boots: ['plate', 'arcane'],
    cape: true,
    backStyles: ['wings', 'halo', 'swords'],
    palettes: [
      ['#18181b', '#f59e0b', '#ff4500'],
      ['#311042', '#e879f9', '#a855f7'],
      ['#0c4a6e', '#38bdf8', '#22d3ee'],
      ['#7f1d1d', '#fde047', '#ef4444'],
    ],
    prefixes: ['Thái Cổ', 'Hỗn Mang', 'Vĩnh Hằng', 'Hủy Diệt', 'Thiên Ma', 'Tối Thượng', 'Cửu U', 'Vô Thượng', 'Thần Uy', 'Bất Tử'],
    middles: ['Hỗn', 'Thái', 'Thiên', 'Thần', 'Ma', 'Long', 'Cửu', 'Đế', 'Vĩnh', 'Tối'],
    roots: ['Chí Tôn', 'Đế Vương', 'Ma Hoàng', 'Thần Vương', 'Long Đế', 'Chúa Tể', 'Ma Đế', 'Cổ Hoàng', 'Thần Đế', 'Bá Chủ'],
    camBasePitch: 0.24,
    camBaseDist: 12.6,
    camBaseFov: 60,
  },
];

// Exact distribution summing to 5,000 distinct characters across 15 classes:
const CLASS_QUOTAS: number[] = [
  350, // Kiếm khách
  330, // Võ tăng
  340, // Sát thủ
  340, // Pháp sư
  330, // Cung thủ
  320, // Xạ thủ
  340, // Chiến binh
  340, // Long thần
  340, // Ma kiếm
  340, // Kiếm tiên
  320, // Thiên sư
  320, // Võ sĩ quyền cước
  330, // Chiến binh nguyên tố
  330, // Quái vật chiến đấu
  330, // Boss huyền thoại
]; // Total = 5,000

function build5000Characters(): CharacterDefinition[] {
  const list: CharacterDefinition[] = [];
  let globalIndex = 1;

  CLASS_TEMPLATES.forEach((tpl, tIdx) => {
    const quota = CLASS_QUOTAS[tIdx];
    for (let i = 0; i < quota; i++) {
      const pName = tpl.prefixes[i % tpl.prefixes.length];
      const mName = tpl.middles[Math.floor(i / tpl.prefixes.length) % tpl.middles.length];
      const rName = tpl.roots[(i * 3 + Math.floor(i / 100) + tIdx) % tpl.roots.length];
      const pal = tpl.palettes[(i + tIdx) % tpl.palettes.length];
      const variance = 0.9 + ((i * 13 + tIdx * 7) % 23) * 0.011;
      const tierNum = Math.floor(i / 100) + 1;
      const suffix = i >= 100 ? ` · Cấp ${tierNum}` : '';

      // Balanced 3/4 cinematic camera preset per character (steady, non-dizzying)
      const angleMode = (i + tIdx * 2) % CAMERA_STYLE_LABELS.length;
      const yawSpread = [0.42, -0.42, 0.68, -0.68, 0.28, -0.28][angleMode];
      const pitchJitter = ((i % 5) - 2) * 0.025;
      const distJitter = ((i % 5) - 2) * 0.45;
      const orbitDir = i % 2 === 0 ? 1 : -1;
      const orbitSpeed = angleMode === 5 || angleMode === 1 ? orbitDir * 0.05 : 0;

      const hpScaleMult = 5.2;
      const voiceProfile: VoiceProfile =
        tpl.charClass === 'Boss huyền thoại' || tpl.charClass === 'Quái vật chiến đấu' || tpl.charClass === 'Long thần'
          ? 'titan'
          : tpl.charClass === 'Sát thủ' || tpl.charClass === 'Ma kiếm'
            ? 'assassin'
            : tpl.charClass === 'Thiên sư' || tpl.charClass === 'Võ tăng'
              ? 'elder'
              : (i + tIdx) % 3 === 1
                ? 'female'
                : 'male';

      list.push({
        id: `hero-${String(globalIndex).padStart(4, '0')}`,
        index: globalIndex,
        name: `${pName} ${mName} ${rName}${suffix}`,
        title: `${tpl.charClass} · ${tpl.sect}`,
        charClass: tpl.charClass,
        sect: tpl.sect,
        combatStyle: tpl.combatStyle,
        preferredRange: tpl.preferredRange,
        maxHp: Math.round(tpl.baseHp * variance * hpScaleMult),
        maxMp: Math.round(tpl.baseMp * variance * 1.45),
        attackPower: Math.round(tpl.baseAtk * (0.94 + (i % 7) * 0.035)),
        defense: Math.round(tpl.baseDef * variance * 1.4),
        moveSpeed: Number((tpl.baseSpeed + ((i % 5) - 2) * 0.22).toFixed(2)),
        critChance: Number(Math.min(0.48, tpl.crit + (i % 4) * 0.02).toFixed(2)),
        scale: Number((tpl.scale + (i % 4) * 0.02).toFixed(2)),
        helm: tpl.helms[i % tpl.helms.length],
        armor: tpl.armors[i % tpl.armors.length],
        weapon: tpl.weapons[i % tpl.weapons.length],
        boots: tpl.boots[i % tpl.boots.length],
        capeEnabled: tpl.cape,
        backAccessory: tpl.backStyles[i % tpl.backStyles.length],
        primaryColor: pal[0],
        accentColor: pal[1],
        auraColor: pal[2],
        skinColor: tpl.charClass === 'Quái vật chiến đấu' ? '#7c8a7a' : '#e8be9e',
        signatureTag: `${tpl.charClass} #${globalIndex}`,
        voiceProfile,
        regenRate: Number((8 + tpl.baseDef * 0.42).toFixed(1)),
        camPreset: {
          yawOffset: yawSpread,
          pitch: Math.max(0.16, Math.min(0.88, tpl.camBasePitch + pitchJitter)),
          dist: Math.max(6.8, Math.min(16.5, tpl.camBaseDist + distJitter)),
          fov: tpl.camBaseFov + ((i % 5) - 2) * 2,
          orbitSpeed,
          label: CAMERA_STYLE_LABELS[angleMode],
        },
      });
      globalIndex++;
    }
  });

  return list;
}

export const CHARACTER_DATABASE: CharacterDefinition[] = build5000Characters();

export const CHARACTER_BY_ID: Record<string, CharacterDefinition> = Object.fromEntries(
  CHARACTER_DATABASE.map((c) => [c.id, c]),
);

export const ALL_CHARACTER_CLASSES: CharacterClass[] = CLASS_TEMPLATES.map((t) => t.charClass);
