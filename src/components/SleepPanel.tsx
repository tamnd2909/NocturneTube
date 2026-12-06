import { useState } from 'react';
import { Moon, Timer, VolumeX, Pause, EyeOff, Lock, X, Plus, Power } from 'lucide-react';
import type { SleepEndAction, SleepSettings } from '../types';
import { formatCountdown } from '../utils/format';

interface SleepPanelProps {
  isOpen: boolean;
  onClose: () => void;
  sleepSettings: SleepSettings;
  onUpdateSleepSettings: (patch: Partial<SleepSettings>) => void;
  timerRemainingSeconds: number | null;
  timerMode: 'minutes' | 'after_video' | null;
  timerEndAction: SleepEndAction;
  onChangeEndAction: (action: SleepEndAction) => void;
  onStartMinuteTimer: (minutes: number) => void;
  onStartAfterVideoTimer: () => void;
  onExtendTimer: (extraMinutes: number) => void;
  onCancelTimer: () => void;
  hasActiveVideo: boolean;
  onTurnScreenOff: () => void;
}

const PRESET_MINUTES = [15, 30, 45, 60, 90];

export function SleepPanel({
  isOpen,
  onClose,
  sleepSettings,
  onUpdateSleepSettings,
  timerRemainingSeconds,
  timerMode,
  timerEndAction,
  onChangeEndAction,
  onStartMinuteTimer,
  onStartAfterVideoTimer,
  onExtendTimer,
  onCancelTimer,
  hasActiveVideo,
  onTurnScreenOff,
}: SleepPanelProps) {
  const [customMinutes, setCustomMinutes] = useState('25');

  if (!isOpen) return null;

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(customMinutes, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 360) {
      onStartMinuteTimer(parsed);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sleep-panel-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-white/[0.1] bg-[#12151E] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Moon className="h-5 w-5 text-amber-400" />
            <h2 id="sleep-panel-title" className="font-display text-lg font-semibold text-slate-100">
              Chế độ ngủ & Hẹn giờ tắt
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white"
            aria-label="Đóng bảng hẹn giờ"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[82vh] space-y-6 overflow-y-auto p-6">
          {/* Section 1: Sleep Timer */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-amber-400" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Hẹn giờ tự động tắt
                </h3>
              </div>
              {(timerRemainingSeconds !== null || timerMode === 'after_video') && (
                <button
                  type="button"
                  onClick={onCancelTimer}
                  className="text-xs font-medium text-rose-400 hover:text-rose-300 whitespace-nowrap"
                >
                  Hủy hẹn giờ
                </button>
              )}
            </div>

            {/* Active Timer Readout */}
            {(timerRemainingSeconds !== null || timerMode === 'after_video') && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3">
                <div>
                  <p className="text-xs text-amber-200/80">Trạng thái hẹn giờ</p>
                  {timerMode === 'after_video' ? (
                    <p className="mt-0.5 text-base font-semibold text-amber-200">
                      Dừng phát sau khi hết video đang xem
                    </p>
                  ) : (
                    <p className="font-mono-nums mt-0.5 text-2xl font-semibold text-amber-300">
                      {formatCountdown(timerRemainingSeconds ?? 0)}
                    </p>
                  )}
                </div>

                {timerMode === 'minutes' && (
                  <button
                    type="button"
                    onClick={() => onExtendTimer(5)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm 5 phút</span>
                  </button>
                )}
              </div>
            )}

            {/* Quick Presets */}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {PRESET_MINUTES.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => onStartMinuteTimer(mins)}
                  className="font-mono-nums min-h-[40px] rounded-lg border border-white/[0.08] bg-[#181C28] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-200 whitespace-nowrap"
                >
                  {mins} phút
                </button>
              ))}
              <button
                type="button"
                disabled={!hasActiveVideo}
                onClick={onStartAfterVideoTimer}
                className={`min-h-[40px] rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  timerMode === 'after_video'
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/[0.08] bg-[#181C28] text-slate-200 hover:border-amber-500/40 hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-40'
                }`}
              >
                Hết video
              </button>
            </div>

            {/* Custom Minutes Form */}
            <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
              <label htmlFor="custom-sleep-minutes" className="sr-only">
                Số phút tùy chỉnh
              </label>
              <input
                id="custom-sleep-minutes"
                type="number"
                min={1}
                max={360}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                placeholder="Số phút (1–360)"
                className="font-mono-nums h-10 w-36 rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
              />
              <button
                type="submit"
                className="h-10 rounded-lg bg-amber-500 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
              >
                Đặt giờ tùy chỉnh
              </button>
            </form>

            {/* End Behavior */}
            <div className="space-y-2 pt-1">
              <p className="text-xs font-medium text-slate-400">Hành động khi hết giờ</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onChangeEndAction('fade_pause')}
                  className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors ${
                    timerEndAction === 'fade_pause'
                      ? 'border-amber-500/45 bg-amber-500/10 text-amber-100'
                      : 'border-white/[0.08] bg-[#161923] text-slate-300 hover:bg-[#1D212E]'
                  }`}
                >
                  <VolumeX className="h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <p className="font-semibold">Giảm âm lượng dần rồi tắt</p>
                    <p className="text-[11px] text-slate-400">Êm ái trong 12 giây cuối</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeEndAction('pause')}
                  className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors ${
                    timerEndAction === 'pause'
                      ? 'border-amber-500/45 bg-amber-500/10 text-amber-100'
                      : 'border-white/[0.08] bg-[#161923] text-slate-300 hover:bg-[#1D212E]'
                  }`}
                >
                  <Pause className="h-4 w-4 shrink-0 text-slate-400" />
                  <div>
                    <p className="font-semibold">Tạm dừng ngay lập tức</p>
                    <p className="text-[11px] text-slate-400">Dừng phát đúng thời điểm 00:00</p>
                  </div>
                </button>
              </div>
            </div>
          </section>

          <hr className="border-white/[0.07]" />

          {/* Section 2: Sleep Mode Visual Sanctuary */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Chế độ ngủ dịu mắt
                </h3>
                <p className="text-xs text-slate-400">
                  Giảm độ sáng toàn màn hình và che hình ảnh sáng chói khi nghe ban đêm
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={sleepSettings.enabled}
                onClick={() => onUpdateSleepSettings({ enabled: !sleepSettings.enabled })}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  sleepSettings.enabled ? 'bg-amber-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                    sleepSettings.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-3 rounded-lg border border-white/[0.07] bg-[#0D1017] p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Độ làm tối màn hình</span>
                  <span className="font-mono-nums text-amber-300">{sleepSettings.dimLevel}%</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={85}
                  step={5}
                  value={sleepSettings.dimLevel}
                  onChange={(e) =>
                    onUpdateSleepSettings({ dimLevel: Number(e.target.value), enabled: true })
                  }
                  aria-label="Độ làm tối màn hình"
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
                <span className="text-xs text-slate-300">
                  Lọc ánh sáng ấm (giảm ánh sáng xanh ban đêm)
                </span>
                <input
                  type="checkbox"
                  checked={sleepSettings.warmTint}
                  onChange={(e) =>
                    onUpdateSleepSettings({ warmTint: e.target.checked, enabled: true })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
                <span className="flex items-center gap-2 text-xs text-slate-300">
                  <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                  <span>Che hình video (chỉ giữ âm thanh khi bật chế độ ngủ)</span>
                </span>
                <input
                  type="checkbox"
                  checked={sleepSettings.hideVideoVisuals}
                  onChange={(e) =>
                    onUpdateSleepSettings({ hideVideoVisuals: e.target.checked, enabled: true })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
                <span className="flex items-center gap-2 text-xs text-slate-300">
                  <Lock className="h-3.5 w-3.5 text-slate-400" />
                  <span>Khóa chạm màn hình tránh bấm nhầm khi ngủ</span>
                </span>
                <input
                  type="checkbox"
                  checked={sleepSettings.lockScreenTap}
                  onChange={(e) =>
                    onUpdateSleepSettings({ lockScreenTap: e.target.checked, enabled: true })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
              </label>

              {hasActiveVideo && (
                <div className="border-t border-white/[0.06] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTurnScreenOff();
                    }}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                  >
                    <Power className="h-4 w-4 text-amber-400" />
                    <span>Tắt đen màn hình ngay (vẫn giữ tiếng phát liên tục)</span>
                  </button>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                    Khi bật chế độ tắt màn hình, âm thanh tiếp tục phát nền và tự động tắt máy/màn hình theo hẹn giờ ngủ.
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
