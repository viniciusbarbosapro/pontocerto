import type { DaySummary, TimeEntry, WorkSettings } from '../types/work';
import { parseTimeToMinutes } from '../utils/timeCalc';

interface DayTimelineBarProps {
  entry: TimeEntry;
  summary: DaySummary;
  settings: WorkSettings;
  nowMinutes: number | null;
}

export function DayTimelineBar({ entry, summary, settings, nowMinutes }: DayTimelineBarProps) {
  const stdStart = parseTimeToMinutes(settings.standardStart) ?? 8 * 60;
  const stdEnd = parseTimeToMinutes(settings.standardEnd) ?? 17 * 60;
  const stdLunchStart = parseTimeToMinutes(settings.standardLunchStart) ?? 12 * 60;
  const stdLunchDur = settings.standardLunchMinutes;

  const actualIn = parseTimeToMinutes(entry.clockIn);
  const actualLunchStart = parseTimeToMinutes(entry.lunchStart);
  const actualLunchEnd = parseTimeToMinutes(entry.lunchEnd);
  const actualOut = parseTimeToMinutes(entry.clockOut);
  const predictedOut = parseTimeToMinutes(summary.expectedClockOut);

  const rangeStart = Math.min(stdStart - 45, actualIn ?? stdStart - 45, 7 * 60);
  const rangeEnd = Math.max(stdEnd + 60, actualOut ?? stdEnd + 60, predictedOut ?? stdEnd + 60, 18 * 60 + 30);
  const totalSpan = Math.max(60, rangeEnd - rangeStart);

  const toPct = (minute: number) =>
    Math.max(0, Math.min(100, ((minute - rangeStart) / totalSpan) * 100));

  const lunchStartMin = actualLunchStart ?? stdLunchStart;
  const baseLunchEndMin = lunchStartMin + stdLunchDur;
  const bonusLunchEndMin = baseLunchEndMin + summary.lunchBonusMinutes;

  const workStartMin = actualIn ?? stdStart;
  const workEndMin = actualOut ?? predictedOut ?? stdEnd;

  const morningLeft = toPct(workStartMin);
  const morningWidth = Math.max(0, toPct(lunchStartMin) - morningLeft);

  const baseLunchLeft = toPct(lunchStartMin);
  const baseLunchWidth = Math.max(0, toPct(baseLunchEndMin) - baseLunchLeft);

  const bonusLeft = toPct(baseLunchEndMin);
  const bonusWidth = summary.lunchBonusMinutes > 0 ? Math.max(0, toPct(bonusLunchEndMin) - bonusLeft) : 0;

  const afternoonStartMin = actualLunchEnd ?? bonusLunchEndMin;
  const afternoonLeft = toPct(afternoonStartMin);
  const afternoonWidth = Math.max(0, toPct(workEndMin) - afternoonLeft);

  const showNowMarker = nowMinutes !== null && nowMinutes >= rangeStart && nowMinutes <= rangeEnd;
  const nowLeft = showNowMarker && nowMinutes !== null ? toPct(nowMinutes) : 0;

  const lunchRangeCenter = (baseLunchLeft + (bonusWidth > 0 ? bonusLeft + bonusWidth : baseLunchLeft + baseLunchWidth)) / 2;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-[#475467]">
        <span>Linha do tempo do dia</span>
        <span className="font-mono tabular-nums">
          Almoço: {summary.expectedLunchStart}–{summary.expectedLunchEnd}
        </span>
      </div>

      <div className="relative h-7 w-full rounded-lg bg-[#F1F3F6] overflow-hidden border border-[#E4E7EC]">
        {/* Morning work block */}
        <div
          className="absolute top-0 bottom-0 bg-[#0F5156] transition-all duration-200"
          style={{
            left: `${morningLeft}%`,
            width: `${morningWidth}%`,
            opacity: actualIn ? 1 : 0.3,
          }}
          title="Período da manhã"
        />

        {/* Standard lunch break */}
        <div
          className="absolute top-0 bottom-0 bg-[#E5E7EB] border-x border-[#D0D5DD]"
          style={{ left: `${baseLunchLeft}%`, width: `${baseLunchWidth}%` }}
          title={`Almoço padrão (${stdLunchDur} min)`}
        />

        {/* Early arrival lunch bonus segment */}
        {bonusWidth > 0 && (
          <div
            className="absolute top-0 bottom-0 bg-[#FDE68A] border-r border-[#D97706]"
            style={{ left: `${bonusLeft}%`, width: `${bonusWidth}%` }}
            title={`Bônus de almoço (+${summary.lunchBonusMinutes} min)`}
          />
        )}

        {/* Afternoon work block */}
        <div
          className="absolute top-0 bottom-0 bg-[#0F5156] transition-all duration-200"
          style={{
            left: `${afternoonLeft}%`,
            width: `${afternoonWidth}%`,
            opacity: actualLunchEnd ? 1 : 0.3,
          }}
          title="Período da tarde"
        />

        {/* Current time vertical marker */}
        {showNowMarker && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#B91C1C] z-10"
            style={{ left: `${nowLeft}%` }}
            aria-label="Horário atual"
          />
        )}
      </div>

      <div className="relative h-4 text-[11px] font-mono tabular-nums text-[#475467]">
        <span
          className="absolute left-0 whitespace-nowrap"
          style={{ left: `${Math.max(0, Math.min(20, morningLeft))}%` }}
        >
          {entry.clockIn ?? settings.standardStart}
        </span>
        <span
          className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-[#111827]"
          style={{ left: `${Math.max(25, Math.min(75, lunchRangeCenter))}%` }}
        >
          {summary.expectedLunchStart}–{summary.expectedLunchEnd}
        </span>
        <span
          className="absolute right-0 whitespace-nowrap"
        >
          {entry.clockOut ?? summary.expectedClockOut ?? settings.standardEnd}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475467] pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#0F5156]" />
          Trabalho
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#E5E7EB] border border-[#D0D5DD]" />
          Almoço ({settings.standardLunchMinutes}m)
        </span>
        {summary.lunchBonusMinutes > 0 && (
          <span className="inline-flex items-center gap-1.5 text-[#92400E] font-medium">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#FDE68A] border border-[#D97706]" />
            Bônus (+{summary.lunchBonusMinutes}m)
          </span>
        )}
      </div>
    </div>
  );
}
