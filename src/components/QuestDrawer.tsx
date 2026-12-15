import React from 'react';
import { CheckCircle2, ScrollText, X } from 'lucide-react';
import { QuestItem } from '../types/game';

interface QuestDrawerProps {
  open: boolean;
  onClose: () => void;
  quests: QuestItem[];
  onClaimReward: (questId: string) => void;
}

export const QuestDrawer: React.FC<QuestDrawerProps> = ({
  open,
  onClose,
  quests,
  onClaimReward,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-xl rounded-xl border border-white/15 bg-[#101520] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <ScrollText className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-white">Nhiệm Vụ Thế Giới Mở</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Đóng bảng nhiệm vụ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.current / q.required) * 100));
            return (
              <div key={q.id} className="p-4 rounded-lg border border-white/10 bg-[#151c2b] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{q.title}</h3>
                    <p className="text-xs text-slate-400 mt-1">{q.description}</p>
                  </div>
                  <span className="text-xs font-mono-tabular text-amber-300 whitespace-nowrap">
                    {q.current}/{q.required}
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      q.completed ? 'bg-emerald-500' : 'bg-sky-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <div className="text-slate-400 font-mono-tabular">
                    Thưởng: +{q.rewardXp} XP · +{q.rewardGold} Vàng
                  </div>
                  {q.claimed ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4" /> Đã Nhận Thưởng
                    </span>
                  ) : q.completed ? (
                    <button
                      onClick={() => onClaimReward(q.id)}
                      className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold transition-colors"
                    >
                      Nhận Thưởng
                    </button>
                  ) : (
                    <span className="text-slate-500">Đang Thực Hiện</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
