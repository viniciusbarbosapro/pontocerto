import { BellRing, Clock, VolumeX } from 'lucide-react';
import type { PunchField } from '../types/work';

export interface ActiveAlarm {
  kind: 'lunchStart' | 'lunchEnd' | 'clockOut';
  title: string;
  description: string;
  actionLabel: string;
  actionField: PunchField;
  timeLabel: string;
}

interface AlarmOverlayProps {
  alarm: ActiveAlarm;
  onAction: (field: PunchField) => void;
  onSnooze: () => void;
  onDismiss: () => void;
}

export function AlarmOverlay({ alarm, onAction, onSnooze, onDismiss }: AlarmOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-dialog-title"
      aria-describedby="alarm-dialog-desc"
    >
      <div className="w-full max-w-md rounded-xl bg-white border border-[#E4E7EC] p-6 shadow-xl">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
            <BellRing className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-mono tabular-nums font-medium text-[#B45309]">
              Alerta de horário · {alarm.timeLabel}
            </p>
            <h2
              id="alarm-dialog-title"
              className="mt-1 text-lg font-semibold text-[#111827] leading-snug"
            >
              {alarm.title}
            </h2>
            <p id="alarm-dialog-desc" className="mt-1.5 text-sm text-[#475467]">
              {alarm.description}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => onAction(alarm.actionField)}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F5156] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0B3E42] transition-colors"
          >
            <Clock className="w-4 h-4 shrink-0" />
            {alarm.actionLabel}
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onSnooze}
              className="min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors"
            >
              Lembrar em 5 min
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#475467] hover:bg-[#F9FAFB] transition-colors"
            >
              <VolumeX className="w-4 h-4 shrink-0" />
              Silenciar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
