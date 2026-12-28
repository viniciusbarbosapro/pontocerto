import {
  Bell,
  Cloud,
  Download,
  LogOut,
  RefreshCw,
  Upload,
  Volume2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  FIELD_CONSTRAINTS,
  type AlarmTone,
  type SyncStatus,
  type WorkSettings,
} from '../types/work';
import {
  formatMinutesHuman,
  formatMinutesToTime,
  parseTimeToMinutes,
} from '../utils/timeCalc';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: WorkSettings;
  user: User | null;
  authBusy: boolean;
  authError: string | null;
  syncStatus: SyncStatus;
  syncErrorMessage: string | null;
  pendingCount: number;
  localEntryCount: number;
  cloudEntryCount: number | null;
  notificationPermission: NotificationPermission | 'unsupported';
  onUpdateSettings: (patch: Partial<WorkSettings>) => void;
  onTestAlarm: () => void;
  onRequestNotifications: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onManualSync: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

const TONE_OPTIONS: Array<{ value: AlarmTone; label: string }> = [
  { value: 'alarm', label: 'Despertador forte' },
  { value: 'bell', label: 'Campainha alta' },
  { value: 'beep', label: 'Bipe contundente' },
  { value: 'chime', label: 'Sino forte' },
];

export function SettingsView({
  settings,
  user,
  authBusy,
  authError,
  syncStatus,
  syncErrorMessage,
  pendingCount,
  localEntryCount,
  cloudEntryCount,
  notificationPermission,
  onUpdateSettings,
  onTestAlarm,
  onRequestNotifications,
  onSignIn,
  onSignOut,
  onManualSync,
  onExportBackup,
  onImportBackup,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);

  const stdStartMin = parseTimeToMinutes(settings.standardStart) ?? 8 * 60;
  const stdLunchStartMin = parseTimeToMinutes(settings.standardLunchStart) ?? 12 * 60;
  const exampleArrival = formatMinutesToTime(stdStartMin - 15);
  const exampleLunchEnd = formatMinutesToTime(
    stdLunchStartMin + settings.standardLunchMinutes + (settings.earlyArrivalAddsToLunch ? 15 : 0)
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onImportBackup(file);
    setBackupFeedback(`Arquivo "${file.name}" importado com sucesso.`);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#111827]">Ajustes</h1>
        <p className="mt-1 text-sm text-[#475467]">
          Personalize sua jornada, alertas sonoros, sincronização na nuvem e dados do PDF mensal.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* 1. Schedule & Lunch Compensation */}
      <section className="rounded-xl bg-white border border-[#E4E7EC] p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#111827]">
            Jornada e regra de almoço
          </h2>
          <p className="mt-1 text-sm text-[#475467]">
            Define os horários de referência usados para calcular o bônus de almoço e as horas extras.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="cfg-start" className="block text-sm font-medium text-[#111827] mb-1.5">
              Entrada padrão
            </label>
            <input
              id="cfg-start"
              type="time"
              value={settings.standardStart}
              onChange={(e) => onUpdateSettings({ standardStart: e.target.value })}
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>

          <div>
            <label htmlFor="cfg-lunch-start" className="block text-sm font-medium text-[#111827] mb-1.5">
              Início almoço
            </label>
            <input
              id="cfg-lunch-start"
              type="time"
              value={settings.standardLunchStart}
              onChange={(e) => onUpdateSettings({ standardLunchStart: e.target.value })}
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>

          <div>
            <label htmlFor="cfg-lunch-mins" className="block text-sm font-medium text-[#111827] mb-1.5">
              Duração almoço (min)
            </label>
            <input
              id="cfg-lunch-mins"
              type="number"
              min={FIELD_CONSTRAINTS.minLunchMinutes}
              max={FIELD_CONSTRAINTS.maxLunchMinutes}
              step={5}
              value={settings.standardLunchMinutes}
              onChange={(e) =>
                onUpdateSettings({
                  standardLunchMinutes: Number(e.target.value) || 60,
                })
              }
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>

          <div>
            <label htmlFor="cfg-end" className="block text-sm font-medium text-[#111827] mb-1.5">
              Saída padrão
            </label>
            <input
              id="cfg-end"
              type="time"
              value={settings.standardEnd}
              onChange={(e) => onUpdateSettings({ standardEnd: e.target.value })}
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>
        </div>

        <label className="flex items-start gap-3 pt-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.earlyArrivalAddsToLunch}
            onChange={(e) =>
              onUpdateSettings({ earlyArrivalAddsToLunch: e.target.checked })
            }
            className="mt-0.5 h-5 w-5 rounded border-[#D0D5DD] accent-[#0F5156]"
          />
          <div>
            <p className="text-sm font-medium text-[#111827]">
              Somar chegada antecipada ao horário de almoço
            </p>
            <p className="mt-0.5 text-xs text-[#475467]">
              Exemplo prático: chegando às{' '}
              <span className="font-mono tabular-nums font-medium text-[#111827]">
                {exampleArrival}
              </span>{' '}
              (15 min antes), seu almoço passa para{' '}
              <span className="font-mono tabular-nums font-medium text-[#111827]">
                {settings.standardLunchStart}–{exampleLunchEnd}
              </span>{' '}
              ({formatMinutesHuman(settings.standardLunchMinutes + (settings.earlyArrivalAddsToLunch ? 15 : 0))}).
            </p>
          </div>
        </label>
      </section>

      {/* 2. Sound Alarms */}
      <section className="rounded-xl bg-white border border-[#E4E7EC] p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#111827]">
              Alertas sonoros (ponto facial)
            </h2>
            <p className="mt-1 text-sm text-[#475467]">
              Áudio amplificado com repetição contínua e vibração até você silenciar ou registrar o ponto.
            </p>
          </div>
          <button
            type="button"
            onClick={onTestAlarm}
            className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap shrink-0"
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            Testar alarme
          </button>
        </div>

        <div className="space-y-3">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.lunchAlarmEnabled}
              onChange={(e) => onUpdateSettings({ lunchAlarmEnabled: e.target.checked })}
              className="mt-0.5 h-5 w-5 rounded border-[#D0D5DD] accent-[#0F5156]"
            />
            <div>
              <p className="text-sm font-medium text-[#111827]">
                Sinal às {settings.standardLunchStart} para ir almoçar
              </p>
              <p className="text-xs text-[#475467]">
                Lembrete para bater o ponto eletrônico por reconhecimento facial.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.returnAlarmEnabled}
              onChange={(e) => onUpdateSettings({ returnAlarmEnabled: e.target.checked })}
              className="mt-0.5 h-5 w-5 rounded border-[#D0D5DD] accent-[#0F5156]"
            />
            <div>
              <p className="text-sm font-medium text-[#111827]">
                Sinal de retorno do almoço
              </p>
              <p className="text-xs text-[#475467]">
                Considera automaticamente os minutos extras de chegada antecipada.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.clockOutAlarmEnabled}
              onChange={(e) => onUpdateSettings({ clockOutAlarmEnabled: e.target.checked })}
              className="mt-0.5 h-5 w-5 rounded border-[#D0D5DD] accent-[#0F5156]"
            />
            <div>
              <p className="text-sm font-medium text-[#111827]">
                Sinal no fim do expediente
              </p>
              <p className="text-xs text-[#475467]">
                Avisa quando você completar a meta diária de trabalho.
              </p>
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E4E7EC]">
          <div>
            <label htmlFor="cfg-tone" className="block text-sm font-medium text-[#111827] mb-1.5">
              Toque do alerta
            </label>
            <select
              id="cfg-tone"
              value={settings.alarmTone}
              onChange={(e) =>
                onUpdateSettings({ alarmTone: e.target.value as AlarmTone })
              }
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            >
              {TONE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="cfg-volume" className="text-sm font-medium text-[#111827]">
                Volume
              </label>
              <span className="text-xs font-mono tabular-nums text-[#475467]">
                {Math.round(settings.alarmVolume * 100)}%
              </span>
            </div>
            <input
              id="cfg-volume"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={settings.alarmVolume}
              onChange={(e) =>
                onUpdateSettings({ alarmVolume: Number(e.target.value) })
              }
              className="w-full h-11 accent-[#0F5156]"
            />
          </div>
        </div>

        {notificationPermission !== 'unsupported' && notificationPermission !== 'granted' && (
          <div className="pt-2 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#475467]">
              Ative notificações do navegador para receber avisos mesmo em outra aba.
            </p>
            <button
              type="button"
              onClick={onRequestNotifications}
              className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5 shrink-0" />
              Permitir notificações
            </button>
          </div>
        )}
      </section>

      {/* 3. Cloud Sync & Offline PWA */}
      <section className="rounded-xl bg-white border border-[#E4E7EC] p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#111827]">
            Sincronização na nuvem e modo offline
          </h2>
          <p className="mt-1 text-sm text-[#475467]">
            Conectado com sua conta Google, cada registro e ajuste é salvo e atualizado automaticamente em tempo real no computador, no aplicativo instalado e no celular — e continua funcionando offline.
          </p>
        </div>

        <div className="pb-5 border-b border-[#E4E7EC] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-0.5 min-w-0">
              {user ? (
                <>
                  <p className="text-sm font-medium text-[#111827] truncate">
                    Conectado como {user.displayName || user.email}
                  </p>
                  <p className="text-xs text-[#475467] truncate">
                    {user.email} ·{' '}
                    {syncStatus === 'offline'
                      ? 'Offline'
                      : syncStatus === 'syncing'
                        ? 'Sincronizando...'
                        : syncStatus === 'pending'
                          ? `${pendingCount} pendente(s)`
                          : syncStatus === 'error'
                            ? 'Falha na sincronização'
                            : 'Sincronizado'}
                  </p>
                  <p className="text-xs text-[#475467] font-mono tabular-nums">
                    {localEntryCount} no aparelho · {cloudEntryCount === null ? '—' : cloudEntryCount} na nuvem
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-[#111827]">
                    Armazenamento local ativo
                  </p>
                  <p className="text-xs text-[#475467]">
                    Entre com Google para sincronizar seus registros entre celular e computador.
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={onManualSync}
                    disabled={syncStatus === 'offline' || syncStatus === 'syncing'}
                    className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm font-medium text-[#111827] hover:bg-[#F9FAFB] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-4 h-4 shrink-0 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                    Sincronizar
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    disabled={authBusy}
                    className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm font-medium text-[#475467] hover:text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    Sair
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authBusy}
                  className="inline-flex items-center gap-2 min-h-[44px] rounded-lg bg-[#0F5156] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B3E42] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Cloud className="w-4 h-4 shrink-0" />
                  {authBusy ? 'Conectando...' : 'Entrar com Google'}
                </button>
              )}
            </div>
          </div>

          {authError && !user && (
            <p
              role="alert"
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs sm:text-sm text-[#B91C1C]"
            >
              {authError}
            </p>
          )}

          {user && syncStatus === 'error' && syncErrorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs sm:text-sm text-[#B91C1C]"
            >
              {syncErrorMessage}
            </p>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium text-[#111827]">Instalar como aplicativo</p>
          <PWAInstallButton />
        </div>

        <div className="pt-4 border-t border-[#E4E7EC] flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            Exportar backup (JSON)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Selecionar arquivo de backup JSON"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-[40px] rounded-lg border border-[#D0D5DD] bg-white px-3.5 py-2 text-sm font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 shrink-0" />
            Importar backup
          </button>
          {backupFeedback && (
            <span className="text-xs text-[#15803D]">{backupFeedback}</span>
          )}
        </div>
      </section>

      {/* 4. Report Profile Metadata */}
      <section className="rounded-xl bg-white border border-[#E4E7EC] p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#111827]">
            Dados para o relatório mensal (PDF)
          </h2>
          <p className="mt-1 text-sm text-[#475467]">
            Essas informações aparecem no cabeçalho e na área de assinatura do PDF.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="cfg-name" className="block text-sm font-medium text-[#111827] mb-1.5">
              Seu nome
            </label>
            <input
              id="cfg-name"
              type="text"
              maxLength={FIELD_CONSTRAINTS.employeeNameMaxLength}
              value={settings.employeeName}
              onChange={(e) => onUpdateSettings({ employeeName: e.target.value })}
              placeholder="Ex.: Maria Silva"
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>

          <div>
            <label htmlFor="cfg-company" className="block text-sm font-medium text-[#111827] mb-1.5">
              Empresa ou setor
            </label>
            <input
              id="cfg-company"
              type="text"
              maxLength={FIELD_CONSTRAINTS.companyNameMaxLength}
              value={settings.companyName}
              onChange={(e) => onUpdateSettings({ companyName: e.target.value })}
              placeholder="Ex.: Operações"
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>

          <div>
            <label htmlFor="cfg-role" className="block text-sm font-medium text-[#111827] mb-1.5">
              Cargo
            </label>
            <input
              id="cfg-role"
              type="text"
              maxLength={FIELD_CONSTRAINTS.roleTitleMaxLength}
              value={settings.roleTitle}
              onChange={(e) => onUpdateSettings({ roleTitle: e.target.value })}
              placeholder="Ex.: Analista"
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}
