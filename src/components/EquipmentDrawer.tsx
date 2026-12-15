import React from 'react';
import { Shield, Sparkles, Sword, X } from 'lucide-react';
import { HeroAppearance, InventoryItem } from '../types/game';

interface EquipmentDrawerProps {
  open: boolean;
  onClose: () => void;
  appearance: HeroAppearance;
  inventory: InventoryItem[];
  onEquipItem: (item: InventoryItem) => void;
  onUseConsumable: (item: InventoryItem) => void;
  onUpdateAppearance: (patch: Partial<HeroAppearance>) => void;
}

const COLOR_SWATCHES = ['#2563eb', '#dc2626', '#059669', '#7c3aed', '#d97706', '#e2e8f0', '#334155'];
const ACCENT_SWATCHES = ['#38bdf8', '#f59e0b', '#f43f5e', '#a855f7', '#22c55e', '#fde047'];

export const EquipmentDrawer: React.FC<EquipmentDrawerProps> = ({
  open,
  onClose,
  appearance,
  inventory,
  onEquipItem,
  onUseConsumable,
  onUpdateAppearance,
}) => {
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
            <h2 className="font-display text-lg font-bold text-white">Kho Đồ & Tùy Biến Nhân Vật 3D</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Hệ thống khung xương dùng chung — thay đổi vũ khí, giáp, mũ và màu sắc trực tiếp theo thời gian thực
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

          {/* Inventory Grid */}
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
        </div>
      </div>
    </div>
  );
};
