import { ChevronLeft, ChevronRight, FileDown, FileSpreadsheet } from 'lucide-react';
import type { MonthlySummary, WorkSettings } from '../types/work';
import { exportMonthlyCsv, exportMonthlyReportPdf } from '../utils/pdfExport';
import {
  formatDateShortPtBr,
  formatDuration,
  formatMinutesHuman,
  formatMonthLabelPtBr,
  formatWeekdayShortPtBr,
  getTargetWorkMinutes,
} from '../utils/timeCalc';

interface ReportViewProps {
  monthKey: string;
  monthSummary: MonthlySummary;
  settings: WorkSettings;
  onChangeMonth: (delta: number) => void;
  onOpenSettings: () => void;
}

export function ReportView({
  monthKey,
  monthSummary,
  settings,
  onChangeMonth,
  onOpenSettings,
}: ReportViewProps) {
  const monthLabel = formatMonthLabelPtBr(monthKey);
  const targetMinutes = getTargetWorkMinutes(settings);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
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
            {monthLabel}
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

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportMonthlyCsv(monthSummary)}
            className="inline-flex items-center gap-1.5 min-h-[42px] rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => exportMonthlyReportPdf(monthSummary, settings)}
            className="inline-flex items-center gap-2 min-h-[42px] rounded-lg bg-[#0F5156] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0B3E42] transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            Baixar Relatório em PDF
          </button>
        </div>
      </div>

      {/* Report Preview Sheet */}
      <article className="rounded-xl bg-white border border-[#E4E7EC] overflow-hidden">
        <div className="bg-[#0F5156] px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-lg font-semibold tracking-tight">PontoCerto</p>
            <p className="text-sm text-white/85">
              Relatório Mensal de Frequência · {monthLabel}
            </p>
          </div>
          <div className="text-xs text-white/80 font-mono tabular-nums">
            Jornada {settings.standardStart}–{settings.standardEnd} · Almoço {settings.standardLunchMinutes}m
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E4E7EC] text-sm">
            <div className="space-y-1 text-[#475467]">
              <p>
                Colaborador:{' '}
                <strong className="text-[#111827]">
                  {settings.employeeName || 'Não informado'}
                </strong>
                {settings.roleTitle ? ` · ${settings.roleTitle}` : ''}
              </p>
              <p>
                Empresa:{' '}
                <strong className="text-[#111827]">
                  {settings.companyName || 'Não informada'}
                </strong>
                {' · '}Meta diária: {formatMinutesHuman(targetMinutes)}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="self-start sm:self-center text-xs font-medium text-[#0F5156] hover:underline whitespace-nowrap"
            >
              Editar dados do cabeçalho
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E4E7EC] rounded-lg bg-[#F8FAFB]">
            <div className="p-4 border-r border-b lg:border-b-0 border-[#E4E7EC]">
              <p className="text-xs text-[#475467]">Dias completos</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#111827]">
                {monthSummary.completeDays}
              </p>
              <p className="mt-0.5 text-xs text-[#475467]">
                {monthSummary.incompleteDays} pendente(s)
              </p>
            </div>

            <div className="p-4 border-b lg:border-b-0 lg:border-r border-[#E4E7EC]">
              <p className="text-xs text-[#475467]">Total trabalhado</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#111827]">
                {formatDuration(monthSummary.totalWorkedMinutes)}
              </p>
              <p className="mt-0.5 text-xs text-[#475467] font-mono tabular-nums">
                Meta: {formatDuration(monthSummary.totalExpectedMinutes)}
              </p>
            </div>

            <div className="p-4 border-r border-[#E4E7EC]">
              <p className="text-xs text-[#475467]">Horas extras</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#15803D]">
                {formatDuration(monthSummary.totalOvertimeMinutes, true)}
              </p>
              <p className="mt-0.5 text-xs text-[#475467] font-mono tabular-nums">
                Débito: {formatDuration(-monthSummary.totalDeficitMinutes)}
              </p>
            </div>

            <div className="p-4">
              <p className="text-xs text-[#475467]">Saldo líquido</p>
              <p
                className={`mt-1 font-mono tabular-nums text-2xl font-semibold ${
                  monthSummary.netBalanceMinutes > 0
                    ? 'text-[#15803D]'
                    : monthSummary.netBalanceMinutes < 0
                      ? 'text-[#B91C1C]'
                      : 'text-[#111827]'
                }`}
              >
                {formatDuration(monthSummary.netBalanceMinutes, true)}
              </p>
              <p className="mt-0.5 text-xs text-[#475467] tabular-nums">
                {monthSummary.toCompensateMinutes > 0
                  ? `A compensar: ${formatMinutesHuman(monthSummary.toCompensateMinutes)}`
                  : monthSummary.totalLateMinutes > 0
                    ? `Atrasos compensados: ${formatMinutesHuman(monthSummary.totalLateMinutes)}`
                    : `Bônus almoço: +${monthSummary.totalEarlyMinutesConverted}m`}
              </p>
            </div>
          </div>

          {/* Preview Table */}
          <div className="overflow-x-auto border border-[#E4E7EC] rounded-lg">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[#E4E7EC] bg-[#F8FAFB] text-left text-xs font-medium text-[#475467]">
                  <th className="py-2.5 px-3 whitespace-nowrap">Data</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Chegada</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Almoço In.</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Volta</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Saída</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Trabalhado</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Saldo</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E7EC]">
                {monthSummary.days.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-sm text-[#475467]">
                      Nenhum registro neste mês. O PDF pode ser gerado mesmo assim ou após registrar seus dias.
                    </td>
                  </tr>
                ) : (
                  monthSummary.days.map(({ entry, summary }) => (
                    <tr key={entry.date}>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-[#111827]">
                        {formatDateShortPtBr(entry.date)}{' '}
                        <span className="font-sans text-xs text-[#475467]">
                          ({formatWeekdayShortPtBr(entry.date)})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {entry.clockIn ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {entry.lunchStart ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {entry.lunchEnd ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#111827]">
                        {entry.clockOut ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#111827]">
                        {summary.status === 'complete'
                          ? formatDuration(summary.workedMinutes)
                          : 'Pendente'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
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
                      <td className="py-2.5 px-3 text-[#475467] max-w-[200px] truncate">
                        {entry.note || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </article>
    </div>
  );
}
