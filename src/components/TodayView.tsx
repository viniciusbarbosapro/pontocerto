import {
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Edit3,
  Play,
  Volume2,
  WifiOff,
  CloudCheck,
  CloudUpload,
} from 'lucide-react';
import type {
  DaySummary,
  MonthlySummary,
  PunchField,
  SyncStatus,
  TimeEntry,
  WorkSettings,
} from '../types/work';
import {
  PUNCH_ACTION_LABELS,
  PUNCH_LABELS,
  PUNCH_ORDER,
  calculateCompensationSplits,
  formatDateLongPtBr,
  formatDuration,
  formatMinutesHuman,
  getExitTimeToZeroMonth,
} from '../utils/timeCalc';
import { DayTimelineBar } from './DayTimelineBar';

interface TodayViewProps {
  now: Date;
  nowMinutes: number;
  todayEntry: TimeEntry;
  todaySummary: DaySummary;
  monthSummary: MonthlySummary;
  settings: WorkSettings;
  syncStatus: SyncStatus;
  pendingCount: number;
  onOneTapPunch: (field: PunchField) => void;
  onEditToday: () => void;
  onToggleLunchAlarm: () => void;
  onTestAlarm: () => void;
  onGoToSync: () => void;
}

const STATUS_DESCRIPTIONS: Record<DaySummary['status'], string> = {
  empty: 'Pronto para iniciar a jornada',
  working: 'Expediente em andamento',
  lunch: 'Em intervalo de almoço',
  returning: 'Retornou do almoço',
  complete: 'Jornada do dia concluída',
  partial: 'Registro parcial',
};

export function TodayView({
  now,
  nowMinutes,
  todayEntry,
  todaySummary,
  monthSummary,
  settings,
  syncStatus,
  pendingCount,
  onOneTapPunch,
  onEditToday,
  onToggleLunchAlarm,
  onTestAlarm,
  onGoToSync,
}: TodayViewProps) {
  const timeFormatted = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);

  const dateLabel = formatDateLongPtBr(todayEntry.date);
  const capitalizedDate = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);

  const nextPunch = todaySummary.nextPunch;

  const syncLabel = (() => {
    if (syncStatus === 'offline') return 'Offline · Salvo no dispositivo';
    if (syncStatus === 'syncing') return 'Sincronizando com a nuvem...';
    if (syncStatus === 'synced') return 'Sincronizado na nuvem';
    if (syncStatus === 'pending') return `${pendingCount} pendente(s) de sincronização`;
    if (syncStatus === 'error') return 'Erro ao sincronizar · Salvo local';
    return 'Modo local · Conectar para sincronizar';
  })();

  const syncIcon = (() => {
    if (syncStatus === 'offline') return <WifiOff className="w-3.5 h-3.5 text-[#B45309] shrink-0" />;
    if (syncStatus === 'synced') return <CloudCheck className="w-3.5 h-3.5 text-[#15803D] shrink-0" />;
    return <CloudUpload className="w-3.5 h-3.5 text-[#475467] shrink-0" />;
  })();

  return (
    <div className="space-y-6">
      {/* Main 2-column balanced workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Clock + One-Tap Punch + 4 Slots */}
        <section className="lg:col-span-7 rounded-xl bg-white border border-[#E4E7EC] p-6 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475467]">
              <span>{capitalizedDate}</span>
              <button
                type="button"
                onClick={onGoToSync}
                className="inline-flex items-center gap-1.5 hover:text-[#111827] transition-colors whitespace-nowrap"
              >
                {syncIcon}
                <span>{syncLabel}</span>
              </button>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
              <div>
                <p
                  className="font-mono tabular-nums font-semibold tracking-tight text-[#111827] leading-none"
                  style={{ fontSize: 'clamp(2.5rem, 5vw, 3.5rem)' }}
                  aria-live="off"
                >
                  {timeFormatted}
                </p>
                <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 text-sm text-[#475467]">
                  <span className="font-medium text-[#111827] whitespace-nowrap">
                    {STATUS_DESCRIPTIONS[todaySummary.status]}
                  </span>
                  <span className="hidden sm:inline" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums whitespace-nowrap">
                    Jornada {settings.standardStart}–{settings.standardEnd}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onEditToday}
                className="self-start sm:self-end inline-flex items-center gap-1.5 min-h-[40px] rounded-lg px-3 py-2 text-sm font-medium text-[#475467] hover:text-[#111827] hover:bg-[#F5F6F8] transition-colors whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4 shrink-0" />
                Ajustar horários
              </button>
            </div>

            {/* Dominant One-Tap Punch CTA */}
            <div className="mt-6">
              {nextPunch ? (
                <button
                  type="button"
                  onClick={() => onOneTapPunch(nextPunch)}
                  className="w-full min-h-[58px] rounded-xl bg-[#0F5156] px-6 py-4 text-base font-semibold text-white hover:bg-[#0B3E42] active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 shadow-sm cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-current shrink-0" />
                  <span>{PUNCH_ACTION_LABELS[nextPunch]}</span>
                  <span className="font-mono tabular-nums text-white/80 font-normal text-sm">
                    · agora
                  </span>
                </button>
              ) : (
                <div className="w-full min-h-[58px] rounded-xl bg-[#E6F2F1] px-5 py-3.5 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2.5 text-[#0F5156] text-center">
                  <span className="inline-flex items-center gap-2 text-sm sm:text-base font-semibold whitespace-nowrap">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    Todos os 4 horários registrados
                  </span>
                  <span className="hidden sm:inline text-[#0F5156]/60" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-sm whitespace-nowrap">
                    {formatDuration(todaySummary.workedMinutes)} trabalhadas
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 4 Interactive Punch Slots */}
          <div className="mt-6 pt-5 border-t border-[#E4E7EC]">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {PUNCH_ORDER.map((field) => {
                const value = todayEntry[field];
                const isNext = nextPunch === field;
                return (
                  <button
                    key={field}
                    type="button"
                    onClick={() => (value ? onEditToday() : onOneTapPunch(field))}
                    aria-label={
                      value
                        ? `${PUNCH_LABELS[field]} registrada às ${value}. Toque para editar.`
                        : `Registrar ${PUNCH_LABELS[field]} agora`
                    }
                    className={`min-h-[76px] rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      value
                        ? 'border-[#E4E7EC] bg-[#F8FAFB] hover:border-[#0F5156]/40'
                        : isNext
                          ? 'border-[#0F5156] bg-[#E6F2F1]/50 hover:bg-[#E6F2F1]'
                          : 'border-dashed border-[#D0D5DD] bg-white hover:border-[#98A2B3]'
                    }`}
                  >
                    <p className="text-xs font-medium text-[#475467] whitespace-nowrap truncate">
                      {PUNCH_LABELS[field]}
                    </p>
                    <p
                      className={`mt-1.5 font-mono tabular-nums text-xl font-semibold ${
                        value ? 'text-[#111827]' : isNext ? 'text-[#0F5156]' : 'text-[#98A2B3]'
                      }`}
                    >
                      {value ?? '--:--'}
                    </p>
                  </button>
                );
              })}
            </div>

            {todaySummary.validationError && (
              <p className="mt-3 text-sm font-medium text-[#B91C1C]" role="alert">
                {todaySummary.validationError}
              </p>
            )}
          </div>
        </section>

        {/* Right: Lunch Compensation Rule + Timeline + 12:00 Sound Alarm */}
        <section className="lg:col-span-5 rounded-xl bg-white border border-[#E4E7EC] p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#111827]">
                {todaySummary.lateMinutes > 0
                  ? 'Atraso e compensação hoje'
                  : 'Compensação de almoço hoje'}
              </h2>
              <Clock className="w-4 h-4 text-[#475467] shrink-0" />
            </div>

            {/* Highlighted Lunch Rule Outcome */}
            <div className="mt-4 pt-4 border-t border-[#E4E7EC]">
              {todaySummary.lunchBonusMinutes > 0 ? (
                <div>
                  <p className="text-sm text-[#475467]">
                    Você chegou <strong className="tabular-nums text-[#111827]">{todaySummary.earlyMinutes} min</strong> antes das{' '}
                    <span className="font-mono tabular-nums">{settings.standardStart}</span>.
                  </p>
                  <p className="mt-1.5 text-xl font-semibold text-[#92400E] tabular-nums">
                    +{todaySummary.lunchBonusMinutes} min de almoço extra
                  </p>
                  <p className="mt-1 text-sm text-[#475467]">
                    Intervalo permitido hoje:{' '}
                    <strong className="font-mono tabular-nums text-[#111827]">
                      {todaySummary.expectedLunchStart}–{todaySummary.expectedLunchEnd}
                    </strong>{' '}
                    ({formatMinutesHuman(todaySummary.allowedLunchMinutes)})
                  </p>
                </div>
              ) : todaySummary.lateMinutes > 0 ? (
                <div>
                  <p className="text-sm text-[#475467]">
                    Você chegou <strong className="tabular-nums text-[#111827]">{todaySummary.lateMinutes} min</strong> após as{' '}
                    <span className="font-mono tabular-nums">{settings.standardStart}</span>.
                  </p>
                  <p className="mt-1.5 text-xl font-semibold text-[#B91C1C] tabular-nums">
                    +{todaySummary.lateMinutes} min para compensar
                  </p>
                  <p className="mt-1 text-sm text-[#475467]">
                    Almoço mantido em{' '}
                    <strong className="font-mono tabular-nums text-[#111827]">
                      {todaySummary.expectedLunchStart}–{todaySummary.expectedLunchEnd}
                    </strong>
                    {todaySummary.status !== 'complete' && todaySummary.expectedClockOut
                      ? ` · Saia às ${todaySummary.expectedClockOut} para compensar hoje.`
                      : todaySummary.balanceMinutes === 0
                        ? ' · Compensado no mesmo dia.'
                        : ' · Veja o saldo na calculadora abaixo.'}
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-sm text-[#475467]">
                    Almoço padrão configurado:{' '}
                    <strong className="font-mono tabular-nums text-[#111827]">
                      {settings.standardLunchStart}–{todaySummary.expectedLunchEnd}
                    </strong>{' '}
                    ({formatMinutesHuman(todaySummary.allowedLunchMinutes)}).
                  </p>
                  <p className="mt-1.5 text-xs text-[#475467]">
                    {settings.earlyArrivalAddsToLunch
                      ? `Ao chegar antes das ${settings.standardStart}, os minutos extras são somados automaticamente ao seu almoço.`
                      : 'Regra de bônus de almoço desativada nos ajustes.'}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-5">
              <DayTimelineBar
                entry={todayEntry}
                summary={todaySummary}
                settings={settings}
                nowMinutes={nowMinutes}
              />
            </div>

            {todaySummary.expectedClockOut && todaySummary.status !== 'complete' && (
              <div className="mt-4 pt-4 border-t border-[#E4E7EC] flex items-center justify-between text-sm">
                <span className="text-[#475467]">
                  {todaySummary.lateMinutes > 0
                    ? 'Saída para compensar atraso hoje'
                    : 'Previsão de saída (8h exatas)'}
                </span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    todaySummary.lateMinutes > 0 ? 'text-[#B91C1C]' : 'text-[#111827]'
                  }`}
                >
                  {todaySummary.expectedClockOut}
                </span>
              </div>
            )}
          </div>

          {/* 12:00 Facial Punch Sound Reminder */}
          <div className="pt-4 border-t border-[#E4E7EC] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#111827]">
                Sinal sonoro das {settings.standardLunchStart}
              </p>
              <p className="text-xs text-[#475467]">
                {settings.lunchAlarmEnabled
                  ? 'Ativo · Toca alto até você confirmar o ponto facial'
                  : 'Desativado para hoje'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onTestAlarm}
                aria-label="Testar som do alerta"
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                Testar som
              </button>
              <button
                type="button"
                onClick={onToggleLunchAlarm}
                aria-pressed={settings.lunchAlarmEnabled}
                aria-label={
                  settings.lunchAlarmEnabled
                    ? 'Desativar alerta sonoro do almoço'
                    : 'Ativar alerta sonoro do almoço'
                }
                className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors ${
                  settings.lunchAlarmEnabled
                    ? 'border-[#0F5156] bg-[#0F5156] text-white hover:bg-[#0B3E42]'
                    : 'border-[#D0D5DD] bg-white text-[#475467] hover:bg-[#F9FAFB]'
                }`}
              >
                {settings.lunchAlarmEnabled ? (
                  <Bell className="w-4 h-4" />
                ) : (
                  <BellOff className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Full-width 4-column KPI strip */}
      <section
        aria-label="Resumo do dia e do mês"
        className="rounded-xl bg-white border border-[#E4E7EC] grid grid-cols-2 lg:grid-cols-4"
      >
        <div className="p-5 border-r border-b lg:border-b-0 border-[#E4E7EC]">
          <p className="text-xs font-medium text-[#475467]">
            Trabalhado hoje{todaySummary.isLiveEstimate ? ' (parcial)' : ''}
          </p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#111827]">
            {formatDuration(todaySummary.workedMinutes)}
          </p>
          <p className="mt-1 text-xs text-[#475467] font-mono tabular-nums">
            Meta: {formatDuration(todaySummary.targetWorkMinutes)}
          </p>
        </div>

        <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#E4E7EC]">
          <p className="text-xs font-medium text-[#475467]">Almoço hoje</p>
          <p className="mt-1.5 tabular-nums text-2xl font-semibold text-[#111827]">
            {todaySummary.actualLunchMinutes !== null
              ? formatMinutesHuman(todaySummary.actualLunchMinutes)
              : formatMinutesHuman(todaySummary.allowedLunchMinutes)}
          </p>
          <p className="mt-1 text-xs text-[#475467] font-mono tabular-nums">
            {todaySummary.actualLunchMinutes !== null ? 'Realizado' : 'Permitido'} ·{' '}
            {todaySummary.expectedLunchStart}–{todaySummary.expectedLunchEnd}
          </p>
        </div>

        <div className="p-5 border-r border-[#E4E7EC]">
          <p className="text-xs font-medium text-[#475467]">Saldo do dia</p>
          <p
            className={`mt-1.5 font-mono tabular-nums text-2xl font-semibold ${
              todaySummary.balanceMinutes === null
                ? 'text-[#475467]'
                : todaySummary.balanceMinutes > 0
                  ? 'text-[#15803D]'
                  : todaySummary.balanceMinutes < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#111827]'
            }`}
          >
            {todaySummary.balanceMinutes !== null
              ? formatDuration(todaySummary.balanceMinutes, true)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-[#475467]">
            {todaySummary.balanceMinutes === null
              ? 'Calculado ao registrar a saída'
              : todaySummary.balanceMinutes > 0
                ? 'Hora extra registrada'
                : todaySummary.balanceMinutes < 0
                  ? 'Débito no banco de horas'
                  : 'Jornada exata'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#475467]">Saldo acumulado no mês</p>
          <p
            className={`mt-1.5 font-mono tabular-nums text-2xl font-semibold ${
              monthSummary.netBalanceMinutes > 0
                ? 'text-[#15803D]'
                : monthSummary.netBalanceMinutes < 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#111827]'
            }`}
          >
            {formatDuration(monthSummary.netBalanceMinutes, true)}
          </p>
          <p className="mt-1 text-xs text-[#475467] font-mono tabular-nums">
            {monthSummary.toCompensateMinutes > 0
              ? `A compensar: ${formatDuration(monthSummary.toCompensateMinutes)}`
              : `${monthSummary.completeDays} dia(s) · Extras ${formatDuration(monthSummary.totalOvertimeMinutes, true)}`}
          </p>
        </div>
      </section>

      {/* Monthly Compensation Calculator */}
      {(() => {
        const owed = monthSummary.toCompensateMinutes;
        const exitToZero = getExitTimeToZeroMonth(
          todaySummary,
          monthSummary,
          settings.standardEnd
        );
        const plans = calculateCompensationSplits(owed, settings.standardEnd, [1, 2, 4]);

        if (owed === 0) {
          return (
            <section
              aria-label="Calculadora de compensação de atrasos"
              className="rounded-xl bg-white border border-[#E4E7EC] px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
            >
              <div>
                <h2 className="text-sm font-semibold text-[#111827]">
                  Calculadora de compensação do mês
                </h2>
                <p className="text-xs text-[#475467]">
                  {monthSummary.totalLateMinutes > 0
                    ? `Todos os ${formatMinutesHuman(monthSummary.totalLateMinutes)} de atraso do mês já foram compensados.`
                    : `Nenhum atraso pendente. Chegando após ${settings.standardStart}, os minutos entram automaticamente aqui.`}
                </p>
              </div>
              <span className="font-mono tabular-nums text-sm font-semibold text-[#15803D] whitespace-nowrap">
                Zerada · 00:00
              </span>
            </section>
          );
        }

        return (
          <section
            aria-label="Calculadora de compensação de atrasos"
            className="rounded-xl bg-white border border-[#E4E7EC] p-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5">
                <p className="text-xs font-medium text-[#B91C1C]">
                  Calculadora de compensação do mês
                </p>
                <p className="mt-1.5 tabular-nums text-3xl font-semibold text-[#111827]">
                  +{formatMinutesHuman(owed)}
                </p>
                <p className="mt-1.5 text-sm text-[#475467]">
                  {todaySummary.lateMinutes > 0 && todaySummary.status !== 'complete' && exitToZero ? (
                    <>
                      Chegada {todaySummary.lateMinutes} min após {settings.standardStart}. Para zerar hoje mesmo, saia às{' '}
                      <strong className="font-mono tabular-nums text-[#111827]">
                        {exitToZero}
                      </strong>
                      .
                    </>
                  ) : exitToZero ? (
                    <>
                      Você pode zerar o saldo hoje saindo às{' '}
                      <strong className="font-mono tabular-nums text-[#111827]">
                        {exitToZero}
                      </strong>{' '}
                      ou dividir nos próximos dias.
                    </>
                  ) : (
                    <>
                      Total pendente para compensar até o fim do mês saindo mais tarde nos próximos dias.
                    </>
                  )}
                </p>
                {monthSummary.totalLateMinutes > 0 && (
                  <p className="mt-2 text-xs text-[#475467] tabular-nums">
                    Atrasos registrados no mês: {formatMinutesHuman(monthSummary.totalLateMinutes)}
                    {monthSummary.netBalanceMinutes > 0 &&
                      ` · Crédito já abatido: ${formatMinutesHuman(monthSummary.netBalanceMinutes)}`}
                  </p>
                )}
              </div>

              <div className="lg:col-span-7 border-t lg:border-t-0 lg:border-l border-[#E4E7EC] pt-4 lg:pt-0 lg:pl-6">
                <p className="text-xs font-medium text-[#475467] mb-3">
                  Opções para zerar o saldo (com base na saída padrão das {settings.standardEnd})
                </p>
                <div className="divide-y divide-[#E4E7EC] border border-[#E4E7EC] rounded-lg">
                  {plans.map((plan) => (
                    <div
                      key={plan.days}
                      className="px-4 py-3 flex items-center justify-between gap-4 text-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[#111827]">
                          {plan.days === 1 ? 'Em 1 dia (hoje)' : `Em ${plan.days} dias`}
                        </span>
                        <span className="block sm:inline sm:ml-2 text-xs text-[#475467] tabular-nums whitespace-nowrap">
                          +{plan.extraMinutesPerDay} min/dia
                          {plan.days > 1 && plan.lastDayMinutes !== plan.extraMinutesPerDay
                            ? ` (último: +${plan.lastDayMinutes} min)`
                            : ''}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-[#0F5156] whitespace-nowrap">
                        Sair às {plan.suggestedExit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        );
      })()}
    </div>
  );
}
