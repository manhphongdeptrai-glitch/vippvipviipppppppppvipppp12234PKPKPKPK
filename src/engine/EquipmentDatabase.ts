import { ArmorStyle, BootStyle, HelmStyle } from '../types/game';
import { ExtendedWeaponStyle, OutfitStyleId, OUTFIT_STYLE_LABELS } from './ClassDatabase';

export type WeaponFamilyCategory =
  | 'Kiếm / Đại Kiếm / Song Kiếm'
  | 'Thương / Kích / Trường Thương'
  | 'Cung / Nỏ Năng Lượng'
  | 'Găng Tay Võ Thuật'
  | 'Quyền Trượng Pháp Thuật'
  | 'Súng Năng Lượng'
  | 'Vũ Khí Cơ Giới'
  | 'Vũ Khí Sinh Học'
  | 'Vũ Khí Nguyên Tố';

export interface WeaponCatalogItem {
  id: string;
  nameVi: string;
  categoryVi: WeaponFamilyCategory;
  weaponStyle: ExtendedWeaponStyle;
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
  atkBonus: number;
  critBonus: number;
  accentColor: string;
  descriptionVi: string;
}

export interface OutfitCatalogItem {
  id: string;
  styleId: OutfitStyleId;
  nameVi: string;
  armorStyle: ArmorStyle;
  helmStyle: HelmStyle;
  bootStyle: BootStyle;
  primaryColor: string;
  accentColor: string;
  hpBonus: number;
  defBonus: number;
  capeEnabled: boolean;
  descriptionVi: string;
}

export const WEAPON_CATALOG: WeaponCatalogItem[] = [
  {
    id: 'eq-wpn-celestial-sword',
    nameVi: 'Thiên Kiếm Thái Bạch',
    categoryVi: 'Kiếm / Đại Kiếm / Song Kiếm',
    weaponStyle: 'runeblade',
    rarity: 'legendary',
    atkBonus: 26,
    critBonus: 0.05,
    accentColor: '#38bdf8',
    descriptionVi: 'Thần kiếm rèn từ tinh thạch thiên giới, chém ra kiếm khí xuyên không.',
  },
  {
    id: 'eq-wpn-inferno-greatsword',
    nameVi: 'Đại Kiếm Viêm Long',
    categoryVi: 'Kiếm / Đại Kiếm / Song Kiếm',
    weaponStyle: 'greatsword',
    rarity: 'mythic',
    atkBonus: 38,
    critBonus: 0.04,
    accentColor: '#ff5722',
    descriptionVi: 'Đại kiếm khổng lồ mang lõi dung nham Long Tộc, sát thương phá giáp cực đại.',
  },
  {
    id: 'eq-wpn-dual-void-blades',
    nameVi: 'Song Kiếm Hư Không',
    categoryVi: 'Kiếm / Đại Kiếm / Song Kiếm',
    weaponStyle: 'daggers',
    rarity: 'epic',
    atkBonus: 28,
    critBonus: 0.1,
    accentColor: '#a855f7',
    descriptionVi: 'Cặp song kiếm sắc lẹm chuyên dùng cho đòn ám sát tốc độ ánh sáng.',
  },
  {
    id: 'eq-wpn-solar-halberd',
    nameVi: 'Long Thương Nhật Quang',
    categoryVi: 'Thương / Kích / Trường Thương',
    weaponStyle: 'halberd',
    rarity: 'legendary',
    atkBonus: 32,
    critBonus: 0.06,
    accentColor: '#f59e0b',
    descriptionVi: 'Chiến kích tầm xa kết hợp mũi thương xuyên phá hàng loạt quân đoàn.',
  },
  {
    id: 'eq-wpn-tempest-bow',
    nameVi: 'Thần Cung Bão Tố',
    categoryVi: 'Cung / Nỏ Năng Lượng',
    weaponStyle: 'bow',
    rarity: 'epic',
    atkBonus: 27,
    critBonus: 0.11,
    accentColor: '#2dd4bf',
    descriptionVi: 'Cung năng lượng gió bắn ra mưa tiễn xuyên giáp từ khoảng cách xa.',
  },
  {
    id: 'eq-wpn-titan-gauntlets',
    nameVi: 'Găng Tay Bá Vương',
    categoryVi: 'Găng Tay Võ Thuật',
    weaponStyle: 'gauntlets',
    rarity: 'legendary',
    atkBonus: 30,
    critBonus: 0.08,
    accentColor: '#f97316',
    descriptionVi: 'Cặp thiết quyền gia cường chấn động địa cầu trong từng cú đấm.',
  },
  {
    id: 'eq-wpn-astral-staff',
    nameVi: 'Quyền Trượng Thái Hư',
    categoryVi: 'Quyền Trượng Pháp Thuật',
    weaponStyle: 'voidstaff',
    rarity: 'mythic',
    atkBonus: 35,
    critBonus: 0.07,
    accentColor: '#c084fc',
    descriptionVi: 'Pháp trượng cộng hưởng nguyên tố và triệu hồi hố đen thiên hà.',
  },
  {
    id: 'eq-wpn-quantum-rifle',
    nameVi: 'Pháo Năng Lượng Lượng Tử',
    categoryVi: 'Súng Năng Lượng',
    weaponStyle: 'rifle',
    rarity: 'legendary',
    atkBonus: 33,
    critBonus: 0.09,
    accentColor: '#06b6d4',
    descriptionVi: 'Súng trường plasma công nghệ tương lai bắn tia laser siêu thanh.',
  },
  {
    id: 'eq-wpn-mech-katana',
    nameVi: 'Đao Cơ Giới Siêu Tần',
    categoryVi: 'Vũ Khí Cơ Giới',
    weaponStyle: 'katana',
    rarity: 'epic',
    atkBonus: 29,
    critBonus: 0.09,
    accentColor: '#22d3ee',
    descriptionVi: 'Lưỡi katana rung siêu âm cắt đứt mọi hợp kim chiến giáp.',
  },
  {
    id: 'eq-wpn-bio-venom-claw',
    nameVi: 'Trảo Sinh Học Vạn Độc',
    categoryVi: 'Vũ Khí Sinh Học',
    weaponStyle: 'daggers',
    rarity: 'epic',
    atkBonus: 28,
    critBonus: 0.1,
    accentColor: '#84cc16',
    descriptionVi: 'Vũ khí sinh học biến dị tiết độc tố ăn mòn sinh lực mục tiêu.',
  },
  {
    id: 'eq-wpn-chaos-runeblade',
    nameVi: 'Thần Kiếm Nguyên Tố Hỗn Mang',
    categoryVi: 'Vũ Khí Nguyên Tố',
    weaponStyle: 'runeblade',
    rarity: 'mythic',
    atkBonus: 40,
    critBonus: 0.08,
    accentColor: '#e879f9',
    descriptionVi: 'Hội tụ ngũ hành nguyên tố và hỗn mang cổ đại trong một thanh kiếm.',
  },
];

export const OUTFIT_CATALOG: OutfitCatalogItem[] = [
  {
    id: 'outfit-than-gioi',
    styleId: 'than_gioi',
    nameVi: OUTFIT_STYLE_LABELS.than_gioi,
    armorStyle: 'paladin',
    helmStyle: 'valkyrie',
    bootStyle: 'plate',
    primaryColor: '#f8fafc',
    accentColor: '#facc15',
    hpBonus: 180,
    defBonus: 14,
    capeEnabled: true,
    descriptionVi: 'Giáp thiên giới mạ vàng tinh khiết với đôi cánh nhỏ trên vương miện.',
  },
  {
    id: 'outfit-ma-gioi',
    styleId: 'ma_gioi',
    nameVi: OUTFIT_STYLE_LABELS.ma_gioi,
    armorStyle: 'reaver',
    helmStyle: 'hood',
    bootStyle: 'strider',
    primaryColor: '#1e1b4b',
    accentColor: '#a855f7',
    hpBonus: 150,
    defBonus: 12,
    capeEnabled: true,
    descriptionVi: 'Chiến bào ma giới gai góc tẩm hắc khí cùng mũ trùm u minh.',
  },
  {
    id: 'outfit-long-toc',
    styleId: 'long_toc',
    nameVi: OUTFIT_STYLE_LABELS.long_toc,
    armorStyle: 'reaver',
    helmStyle: 'knight',
    bootStyle: 'plate',
    primaryColor: '#991b1b',
    accentColor: '#f59e0b',
    hpBonus: 210,
    defBonus: 16,
    capeEnabled: true,
    descriptionVi: 'Giáp vảy rồng đỏ rực kết hợp mũ trụ sừng rồng uy nghiêm.',
  },
  {
    id: 'outfit-co-dai',
    styleId: 'chien_binh_co_dai',
    nameVi: OUTFIT_STYLE_LABELS.chien_binh_co_dai,
    armorStyle: 'vanguard',
    helmStyle: 'knight',
    bootStyle: 'plate',
    primaryColor: '#57534e',
    accentColor: '#eab308',
    hpBonus: 220,
    defBonus: 18,
    capeEnabled: false,
    descriptionVi: 'Bộ giáp đồng thép cổ đại vững chắc như thành trì bất khả chiến bại.',
  },
  {
    id: 'outfit-tuong-lai',
    styleId: 'cong_nghe_tuong_lai',
    nameVi: OUTFIT_STYLE_LABELS.cong_nghe_tuong_lai,
    armorStyle: 'vanguard',
    helmStyle: 'knight',
    bootStyle: 'arcane',
    primaryColor: '#334155',
    accentColor: '#06b6d4',
    hpBonus: 170,
    defBonus: 15,
    capeEnabled: false,
    descriptionVi: 'Chiến giáp nano phản lực tích hợp lõi năng lượng lượng tử phát sáng.',
  },
  {
    id: 'outfit-sinh-hoc',
    styleId: 'giap_sinh_hoc',
    nameVi: OUTFIT_STYLE_LABELS.giap_sinh_hoc,
    armorStyle: 'reaver',
    helmStyle: 'hair',
    bootStyle: 'strider',
    primaryColor: '#14532d',
    accentColor: '#a3e635',
    hpBonus: 165,
    defBonus: 13,
    capeEnabled: true,
    descriptionVi: 'Lớp vỏ sinh học cộng sinh tự tái tạo và tỏa phát quang sinh học.',
  },
  {
    id: 'outfit-huyen-thoai',
    styleId: 'huyen_thoai',
    nameVi: OUTFIT_STYLE_LABELS.huyen_thoai,
    armorStyle: 'battlemage',
    helmStyle: 'circlet',
    bootStyle: 'arcane',
    primaryColor: '#0284c7',
    accentColor: '#38bdf8',
    hpBonus: 190,
    defBonus: 14,
    capeEnabled: true,
    descriptionVi: 'Chiến bào huyền thoại thanh thoát với vòng ngọc hoàng gia.',
  },
  {
    id: 'outfit-di-gioi',
    styleId: 'di_gioi',
    nameVi: OUTFIT_STYLE_LABELS.di_gioi,
    armorStyle: 'battlemage',
    helmStyle: 'valkyrie',
    bootStyle: 'arcane',
    primaryColor: '#4c1d95',
    accentColor: '#e879f9',
    hpBonus: 200,
    defBonus: 15,
    capeEnabled: true,
    descriptionVi: 'Trang phục từ chiều không gian khác với cổ ngữ tím hồng rực rỡ.',
  },
];
