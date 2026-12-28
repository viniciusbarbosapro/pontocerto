import { ChevronLeft, ChevronRight, Edit3, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MonthlySummary, TimeEntry } from '../types/work';
import {
  formatDateShortPtBr,
  formatDuration,
  formatMinutesHuman,
  formatMonthLabelPtBr,
  formatWeekdayShortPtBr,
} from '../utils/timeCalc';

type FilterMode = 'all' | 'overtime' | 'deficit' | 'incomplete';

interface HistoryViewProps {
  monthKey: string;
  monthSummary: MonthlySummary;
  onChangeMonth: (delta: number) => void;
  onAddEntry: () => void;
  onEditEntry: (entry: TimeEntry) => void;
}

const FILTER_LABELS: Array<{ id: FilterMode; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'overtime', label: 'Extras' },
  { id: 'deficit', label: 'Débitos' },
  { id: 'incomplete', label: 'Pendentes' },
];

export function HistoryView({
  monthKey,
  monthSummary,
  onChangeMonth,
  onAddEntry,
  onEditEntry,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<FilterMode>('all');

  const filteredDays = useMemo(() => {
    const items = [...monthSummary.days].reverse(); // newest first
    if (filter === 'overtime') {
      return items.filter(({ summary }) => summary.overtimeMinutes > 0);
    }
    if (filter === 'deficit') {
      return items.filter(({ summary }) => summary.deficitMinutes > 0);
    }
    if (filter === 'incomplete') {
      return items.filter(({ summary }) => summary.status !== 'complete');
    }
    return items;
  }, [monthSummary.days, filter]);

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeMonth(-1)}
            aria-label="Mês anterior"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E4E7EC] bg-white text-[#111827] hover:bg-[#F9FAFB] transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h1 className="min-w-[168px] text-center text-base font-semibold text-[#111827]">
            {formatMonthLabelPtBr(monthKey)}
          </h1>
          <button
            type="button"
            onClick={() => onChangeMonth(1)}
            aria-label="Próximo mês"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E4E7EC] bg-white text-[#111827] hover:bg-[#F9FAFB] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#E9ECEF]" role="group" aria-label="Filtrar registros">
            {FILTER_LABELS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === item.id
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#475467] hover:text-[#111827]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onAddEntry}
            className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg bg-[#0F5156] px-4 py-2 text-sm font-medium text-white hover:bg-[#0B3E42] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Lançar dia
          </button>
        </div>
      </div>

      {/* Pending Compensation Summary Strip */}
      {(monthSummary.toCompensateMinutes > 0 || monthSummary.totalLateMinutes > 0) && (
        <div className="rounded-xl bg-white border border-[#E4E7EC] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#475467]">
            <span>
              Atrasos no mês:{' '}
              <strong className="tabular-nums text-[#111827]">
                {formatMinutesHuman(monthSummary.totalLateMinutes)}
              </strong>
            </span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span>
              Horas extras geradas:{' '}
              <strong className="font-mono tabular-nums text-[#15803D]">
                {formatDuration(monthSummary.totalOvertimeMinutes, true)}
              </strong>
            </span>
          </div>
          <div
            className={`font-mono tabular-nums font-semibold ${
              monthSummary.toCompensateMinutes > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
            }`}
          >
            {monthSummary.toCompensateMinutes > 0
              ? `A compensar: ${formatMinutesHuman(monthSummary.toCompensateMinutes)}`
              : 'Compensação zerada (00:00)'}
          </div>
        </div>
      )}

      {/* Table Card */}
      <div className="rounded-xl bg-white border border-[#E4E7EC] overflow-hidden">
        {filteredDays.length === 0 ? (
          <div className="p-10 text-center">
            <h2 className="text-base font-semibold text-[#111827]">
              Nenhum registro neste filtro
            </h2>
            <p className="mt-1.5 text-sm text-[#475467] max-w-sm mx-auto">
              Registre seus horários na tela Hoje com um toque ou lance um dia manualmente para acompanhar horas extras e banco de horas.
            </p>
            <button
              type="button"
              onClick={onAddEntry}
              className="mt-5 inline-flex items-center gap-1.5 min-h-[44px] rounded-lg bg-[#0F5156] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B3E42] transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Lançar primeiro registro
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F8FAFB] text-left text-xs font-medium text-[#475467]">
                  <th className="py-3 px-4 whitespace-nowrap">Data</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Chegada</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Almoço In.</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Volta</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Saída</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Almoço</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Total</th>
                  <th className="py-3 px-3 whitespace-nowrap text-right">Saldo</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {filteredDays.map(({ entry, summary }) => (
                  <tr
                    key={entry.date}
                    className="hover:bg-[#F9FAFB] transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono tabular-nums font-medium text-[#111827]">
                        {formatDateShortPtBr(entry.date)}
                      </span>
                      <span className="ml-1.5 text-xs text-[#475467]">
                        · {formatWeekdayShortPtBr(entry.date)}
                      </span>
                      {entry.pendingSync && (
                        <span className="ml-1.5 text-xs text-[#B45309]">· local</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                      {entry.clockIn ?? '—'}
                      {summary.lateMinutes > 0 && (
                        <span className="ml-1 text-xs text-[#B91C1C]">
                          (+{summary.lateMinutes}m)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827]">
                      {entry.lunchStart ?? '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827]">
                      {entry.lunchEnd ?? '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#111827]">
                      {entry.clockOut ?? '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#475467] whitespace-nowrap">
                      {summary.actualLunchMinutes !== null
                        ? `${summary.actualLunchMinutes}m`
                        : '—'}
                      {summary.lunchBonusMinutes > 0 && (
                        <span className="ml-1 text-xs text-[#92400E]">
                          (+{summary.lunchBonusMinutes}m)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#111827]">
                      {summary.status === 'complete'
                        ? formatDuration(summary.workedMinutes)
                        : 'Pendente'}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${
                        summary.balanceMinutes === null
                          ? 'text-[#475467]'
                          : summary.balanceMinutes > 0
                            ? 'text-[#15803D]'
                            : summary.balanceMinutes < 0
                              ? 'text-[#B91C1C]'
                              : 'text-[#111827]'
                      }`}
                    >
                      {summary.balanceMinutes !== null
                        ? formatDuration(summary.balanceMinutes, true)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        aria-label={`Editar registro de ${formatDateShortPtBr(entry.date)}`}
                        className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-[#475467] hover:text-[#0F5156] hover:bg-[#E6F2F1] transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
