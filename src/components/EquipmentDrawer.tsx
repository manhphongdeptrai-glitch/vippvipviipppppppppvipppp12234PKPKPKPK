import React, { useState } from 'react';
import { Crown, Shield, Sparkles, Sword, X } from 'lucide-react';
import { OUTFIT_CATALOG, OutfitCatalogItem, WEAPON_CATALOG, WeaponCatalogItem } from '../engine/EquipmentDatabase';
import { EVOLUTION_TIERS, EvolutionTier } from '../engine/EvolutionDatabase';
import { HeroAppearance, InventoryItem } from '../types/game';

interface EquipmentDrawerProps {
  open: boolean;
  onClose: () => void;
  appearance: HeroAppearance;
  inventory: InventoryItem[];
  equippedWeaponId: string;
  equippedOutfitId: string;
  playerEvolutionTier: EvolutionTier;
  gold: number;
  rpgEssence: number;
  onEquipItem: (item: InventoryItem) => void;
  onUseConsumable: (item: InventoryItem) => void;
  onUpdateAppearance: (patch: Partial<HeroAppearance>) => void;
  onEquipVisualWeapon: (weapon: WeaponCatalogItem) => void;
  onEquipVisualOutfit: (outfit: OutfitCatalogItem) => void;
  onUpgradeEvolution: () => void;
}

const COLOR_SWATCHES = ['#2563eb', '#dc2626', '#059669', '#7c3aed', '#d97706', '#e2e8f0', '#334155'];
const ACCENT_SWATCHES = ['#38bdf8', '#f59e0b', '#f43f5e', '#a855f7', '#22c55e', '#fde047'];

export const EquipmentDrawer: React.FC<EquipmentDrawerProps> = ({
  open,
  onClose,
  appearance,
  inventory,
  equippedWeaponId,
  equippedOutfitId,
  playerEvolutionTier,
  gold,
  rpgEssence,
  onEquipItem,
  onUseConsumable,
  onUpdateAppearance,
  onEquipVisualWeapon,
  onEquipVisualOutfit,
  onUpgradeEvolution,
}) => {
  const [drawerTab, setDrawerTab] = useState<'weapons' | 'outfits' | 'evolution' | 'bag'>('weapons');
  if (!open) return null;

  const rarityColor = (rarity: InventoryItem['rarity']) => {
    switch (rarity) {
      case 'legendary':
        return 'text-amber-400';
      case 'epic':
        return 'text-purple-400';
      case 'rare':
        return 'text-sky-400';
      default:
        return 'text-slate-400';
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-3xl max-h-[84vh] flex flex-col rounded-xl border border-white/15 bg-[#101520] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-white">Trang Bị 3D · 8 Phong Cách Giáp &amp; 7 Cấp Tiến Hóa</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Vũ khí, trang phục &amp; hình thái tiến hóa thay đổi trực tiếp trên mô hình 3D thời gian thực
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Đóng kho đồ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 px-6 py-2.5 border-b border-white/10 bg-[#141a27]">
          <button
            onClick={() => setDrawerTab('weapons')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              drawerTab === 'weapons' ? 'bg-sky-500 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            9+ Dòng Vũ Khí ({WEAPON_CATALOG.length})
          </button>
          <button
            onClick={() => setDrawerTab('outfits')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              drawerTab === 'outfits' ? 'bg-amber-400 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            8 Phong Cách Trang Phục
          </button>
          <button
            onClick={() => setDrawerTab('evolution')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              drawerTab === 'evolution' ? 'bg-purple-500 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            7 Cấp Tiến Hóa (Cấp {playerEvolutionTier})
          </button>
          <button
            onClick={() => setDrawerTab('bag')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              drawerTab === 'bag' ? 'bg-emerald-500 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Túi Đồ &amp; Dược Phẩm ({inventory.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Quick Customization Bar */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-lg border border-white/10 bg-[#151c2b]">
            <div>
              <span className="text-xs font-medium text-slate-300 block mb-2">Màu Giáp Chính</span>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => onUpdateAppearance({ primaryColor: hex })}
                    className={`w-6 h-6 rounded-md border transition-transform ${
                      appearance.primaryColor === hex ? 'border-white scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Chọn màu giáp ${hex}`}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="text-xs font-medium text-slate-300 block mb-2">Màu Viền & Cổ Ngữ</span>
              <div className="flex flex-wrap gap-2">
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => onUpdateAppearance({ accentColor: hex })}
                    className={`w-6 h-6 rounded-md border transition-transform ${
                      appearance.accentColor === hex ? 'border-white scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Chọn màu cổ ngữ ${hex}`}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-between">
              <span className="text-xs font-medium text-slate-300 block mb-2">Áo Choàng & Giày</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onUpdateAppearance({ capeEnabled: !appearance.capeEnabled })}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                    appearance.capeEnabled
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  Áo Choàng: {appearance.capeEnabled ? 'Bật' : 'Tắt'}
                </button>
                <button
                  onClick={() =>
                    onUpdateAppearance({
                      boots:
                        appearance.boots === 'plate'
                          ? 'arcane'
                          : appearance.boots === 'arcane'
                            ? 'strider'
                            : 'plate',
                    })
                  }
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  Giày: {appearance.boots}
                </button>
              </div>
            </div>
          </div>

          {drawerTab === 'weapons' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {WEAPON_CATALOG.map((w) => {
                const eq = w.id === equippedWeaponId;
                return (
                  <div
                    key={w.id}
                    className={`p-4 rounded-lg border flex flex-col justify-between gap-2 ${
                      eq ? 'border-sky-400 bg-sky-500/10' : 'border-white/10 bg-[#141a27]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{w.nameVi}</span>
                        <span className="text-[10px] font-semibold uppercase text-amber-300">{w.rarity}</span>
                      </div>
                      <div className="text-[11px] text-sky-300 mt-0.5">{w.categoryVi}</div>
                      <p className="text-xs text-slate-400 mt-1">{w.descriptionVi}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs font-mono-tabular">
                      <span className="text-slate-300">
                        +{w.atkBonus} ATK · +{Math.round(w.critBonus * 100)}% Crit
                      </span>
                      <button
                        onClick={() => onEquipVisualWeapon(w)}
                        disabled={eq}
                        className={`px-3 py-1 rounded text-xs font-semibold ${
                          eq ? 'bg-sky-500/20 text-sky-300' : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                        }`}
                      >
                        {eq ? 'Đang Cầm' : 'Trang Bị 3D'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {drawerTab === 'outfits' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {OUTFIT_CATALOG.map((o) => {
                const eq = o.styleId === equippedOutfitId;
                return (
                  <div
                    key={o.id}
                    className={`p-4 rounded-lg border flex flex-col justify-between gap-2 ${
                      eq ? 'border-amber-400 bg-amber-500/10' : 'border-white/10 bg-[#141a27]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{o.nameVi}</span>
                        <span
                          className="w-4 h-4 rounded-full border border-white/30"
                          style={{ backgroundColor: o.accentColor }}
                        />
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{o.descriptionVi}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs font-mono-tabular">
                      <span className="text-slate-300">
                        +{o.hpBonus} HP · +{o.defBonus} DEF
                      </span>
                      <button
                        onClick={() => onEquipVisualOutfit(o)}
                        disabled={eq}
                        className={`px-3 py-1 rounded text-xs font-semibold ${
                          eq ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        }`}
                      >
                        {eq ? 'Đang Mặc' : 'Thay Giáp 3D'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {drawerTab === 'evolution' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-purple-400/40 bg-purple-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-white flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-amber-400" />
                    Hệ Thống Tiến Hóa 7 Cấp — Hiện Tại: Cấp {playerEvolutionTier}/7
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5 font-mono-tabular">
                    Tài nguyên: {gold.toLocaleString('vi-VN')} Vàng · {rpgEssence} Tinh Hoa Thần Thú
                  </div>
                </div>
                {playerEvolutionTier < 7 && (
                  <button
                    onClick={onUpgradeEvolution}
                    disabled={
                      gold < EVOLUTION_TIERS[playerEvolutionTier].goldCost ||
                      rpgEssence < EVOLUTION_TIERS[playerEvolutionTier].essenceCost
                    }
                    className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-bold"
                  >
                    Đột Phá Lên Cấp {playerEvolutionTier + 1} ({EVOLUTION_TIERS[playerEvolutionTier].goldCost}V ·{' '}
                    {EVOLUTION_TIERS[playerEvolutionTier].essenceCost}TH)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {EVOLUTION_TIERS.map((evo) => {
                  const unlocked = evo.tier <= playerEvolutionTier;
                  return (
                    <div
                      key={evo.tier}
                      className={`p-3.5 rounded-lg border ${
                        evo.tier === playerEvolutionTier
                          ? 'border-amber-400 bg-amber-500/10'
                          : unlocked
                            ? 'border-emerald-500/40 bg-emerald-500/5'
                            : 'border-white/10 bg-[#141a27]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span style={{ color: evo.badgeColor }}>
                          Cấp {evo.tier}: {evo.nameVi}
                        </span>
                        <span className="font-mono-tabular text-slate-300">
                          x{evo.statMultiplier} Chỉ Số · +{Math.round(evo.skillPowerBonus * 100)}% Skill
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1">{evo.summaryVi}</p>
                      <div className="text-[10px] text-amber-300 mt-1">{evo.unlockedFeatureVi}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {drawerTab === 'bag' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {inventory.map((item) => (
                <div
                  key={item.id}
                  className={`p-4 rounded-lg border transition-colors flex flex-col justify-between gap-3 ${
                    item.equipped
                      ? 'border-amber-400/50 bg-amber-500/10'
                      : 'border-white/10 bg-[#141a27] hover:border-white/20'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {item.category === 'weapon' ? (
                          <Sword className="w-4 h-4 text-sky-400 shrink-0" />
                        ) : item.category === 'consumable' ? (
                          <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                        <h3 className="text-sm font-semibold text-white">{item.name}</h3>
                      </div>
                      <span className={`text-xs font-medium capitalize ${rarityColor(item.rarity)}`}>
                        {item.rarity}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{item.description}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <div className="text-xs text-slate-300 font-mono-tabular">
                      {item.statBonus} {item.quantity > 1 ? `· SL: ${item.quantity}` : ''}
                    </div>
                    {item.category === 'consumable' ? (
                      <button
                        disabled={item.quantity <= 0}
                        onClick={() => onUseConsumable(item)}
                        className="px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition-colors whitespace-nowrap"
                      >
                        Sử Dụng
                      </button>
                    ) : (
                      <button
                        onClick={() => onEquipItem(item)}
                        disabled={item.equipped}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                          item.equipped
                            ? 'bg-amber-500/20 text-amber-300 cursor-default'
                            : 'bg-sky-600 hover:bg-sky-500 text-white'
                        }`}
                      >
                        {item.equipped ? 'Đang Trang Bị' : 'Trang Bị'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
