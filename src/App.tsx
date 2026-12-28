import {
  CalendarClock,
  Clock,
  FileDown,
  FileText,
  Settings,
  WifiOff,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlarmOverlay, type ActiveAlarm } from './components/AlarmOverlay';
import { EntryEditorModal } from './components/EntryEditorModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HistoryView } from './components/HistoryView';
import { ReportView } from './components/ReportView';
import { SettingsView } from './components/SettingsView';
import { TodayView } from './components/TodayView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  auth,
  deleteRemoteEntry,
  fetchUserEntries,
  fetchUserSettings,
  signInWithGoogle,
  signOutUser,
  testConnection,
  upsertRemoteEntry,
  upsertRemoteSettings,
} from './services/firebase';
import type {
  AppView,
  PunchField,
  SyncStatus,
  TimeEntry,
  WorkSettings,
} from './types/work';
import {
  playAlarmSound,
  requestNotificationPermission,
  showBrowserNotification,
  stopAlarmSound,
  unlockAudio,
} from './utils/audioAlarm';
import { exportMonthlyReportPdf } from './utils/pdfExport';
import {
  hasAlarmFired,
  loadLocalEntries,
  loadLocalSettings,
  loadSettingsPendingFlag,
  markAlarmFired,
  saveLocalEntries,
  saveLocalSettings,
  saveSettingsPendingFlag,
} from './utils/storage';
import {
  PUNCH_LABELS,
  calculateDaySummary,
  calculateMonthlySummary,
  createEmptyEntry,
  getLocalDateKey,
  getLocalTimeString,
  getMonthKey,
  isValidDateKey,
  parseTimeToMinutes,
  sanitizeNote,
  sanitizeSettings,
  shiftMonthKey,
} from './utils/timeCalc';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof Clock }> = [
  { id: 'today', label: 'Hoje', icon: Clock },
  { id: 'history', label: 'Histórico', icon: CalendarClock },
  { id: 'report', label: 'Relatório', icon: FileText },
  { id: 'settings', label: 'Ajustes', icon: Settings },
];

export default function App() {
  const isOnline = useOnlineStatus();

  const [view, setView] = useState<AppView>('today');
  const [now, setNow] = useState<Date>(() => new Date());
  const [entries, setEntries] = useState<Record<string, TimeEntry>>(() => loadLocalEntries());
  const [settings, setSettings] = useState<WorkSettings>(() => loadLocalSettings());
  const [settingsPending, setSettingsPending] = useState<boolean>(() => loadSettingsPendingFlag());
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getMonthKey(getLocalDateKey())
  );

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);

  const [editorState, setEditorState] = useState<{
    entry: TimeEntry;
    isNew: boolean;
  } | null>(null);

  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarm | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const snoozeUntilRef = useRef<Record<string, number>>({});
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const settingsDebounceRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  // Persist locally on changes
  useEffect(() => {
    saveLocalEntries(entries);
  }, [entries]);

  useEffect(() => {
    saveLocalSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveSettingsPendingFlag(settingsPending);
  }, [settingsPending]);

  // Live clock tick
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Firebase startup connection check + auth listener
  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const todayKey = getLocalDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todayEntry = useMemo(
    () => entries[todayKey] ?? createEmptyEntry(todayKey),
    [entries, todayKey]
  );

  const todaySummary = useMemo(
    () => calculateDaySummary(todayEntry, settings, nowMinutes),
    [todayEntry, settings, nowMinutes]
  );

  const currentMonthSummary = useMemo(
    () => calculateMonthlySummary(Object.values(entries), getMonthKey(todayKey), settings),
    [entries, todayKey, settings]
  );

  const selectedMonthSummary = useMemo(
    () => calculateMonthlySummary(Object.values(entries), selectedMonth, settings),
    [entries, selectedMonth, settings]
  );

  const pendingCount = useMemo(
    () =>
      Object.values(entries).filter((item) => item.pendingSync).length +
      (settingsPending ? 1 : 0),
    [entries, settingsPending]
  );

  const syncStatus: SyncStatus = useMemo(() => {
    if (!isOnline) return 'offline';
    if (!user) return 'local';
    if (syncing) return 'syncing';
    if (syncError) return 'error';
    if (pendingCount > 0) return 'pending';
    return 'synced';
  }, [isOnline, user, syncing, syncError, pendingCount]);

  // Full bi-directional sync (upload pending offline changes + pull remote records)
  const syncWithCloud = useCallback(
    async (uid: string, quiet = false) => {
      if (!navigator.onLine) return;
      setSyncing(true);
      setSyncError(false);
      try {
        // 1. Push pending local entries
        const localMap = { ...entriesRef.current };
        const pendingEntries = Object.values(localMap).filter((item) => item.pendingSync);
        for (const item of pendingEntries) {
          await upsertRemoteEntry(uid, item);
          localMap[item.date] = { ...item, pendingSync: false };
        }

        // 2. Pull remote entries and merge with local (latest wins)
        const remoteMap = await fetchUserEntries(uid);
        const merged: Record<string, TimeEntry> = { ...localMap };
        for (const [dateKey, remote] of Object.entries(remoteMap)) {
          const local = merged[dateKey];
          if (!local || (!local.pendingSync && remote.updatedAtMs >= local.updatedAtMs)) {
            merged[dateKey] = remote;
          }
        }
        setEntries(merged);

        // 3. Sync settings
        if (loadSettingsPendingFlag()) {
          await upsertRemoteSettings(uid, settingsRef.current);
          setSettingsPending(false);
        } else {
          const remoteSettings = await fetchUserSettings(uid);
          if (remoteSettings) {
            setSettings(remoteSettings);
          } else {
            await upsertRemoteSettings(uid, settingsRef.current);
          }
        }

        if (!quiet) {
          showToast('Dados sincronizados com a nuvem.');
        }
      } catch (err) {
        console.error('Sync failed:', err);
        setSyncError(true);
        if (!quiet) {
          showToast('Não foi possível sincronizar agora. Os dados estão salvos neste dispositivo.');
        }
      } finally {
        setSyncing(false);
      }
    },
    [showToast]
  );

  // Auto-sync when authenticated and back online
  useEffect(() => {
    if (authReady && user && isOnline) {
      void syncWithCloud(user.uid, true);
    }
  }, [authReady, user, isOnline, syncWithCloud]);

  // Scheduled Sound Alarms (12:00 facial punch, return from lunch, clock-out)
  useEffect(() => {
    if (activeAlarm) return;
    const nowMs = now.getTime();
    const currentMin = now.getHours() * 60 + now.getMinutes();

    const triggerAlarm = (alarm: ActiveAlarm, alarmId: string) => {
      markAlarmFired(alarmId);
      setActiveAlarm(alarm);
      void playAlarmSound(settings.alarmTone, settings.alarmVolume);
      showBrowserNotification(alarm.title, alarm.description);
    };

    // 1. Lunch start alarm (default 12:00 for facial punch)
    const stdLunchStart = parseTimeToMinutes(settings.standardLunchStart);
    if (
      settings.lunchAlarmEnabled &&
      stdLunchStart !== null &&
      !todayEntry.lunchStart &&
      currentMin >= stdLunchStart &&
      currentMin <= stdLunchStart + 10
    ) {
      const alarmId = `${todayKey}-lunchStart-${settings.standardLunchStart}`;
      const snoozeUntil = snoozeUntilRef.current[alarmId] ?? 0;
      if (!hasAlarmFired(alarmId) && nowMs >= snoozeUntil) {
        triggerAlarm(
          {
            kind: 'lunchStart',
            title: `São ${settings.standardLunchStart}! Hora do almoço.`,
            description:
              'Lembre-se de bater o ponto eletrônico por reconhecimento facial antes de sair.',
            actionLabel: 'Registrar Almoço Agora',
            actionField: 'lunchStart',
            timeLabel: settings.standardLunchStart,
          },
          alarmId
        );
        return;
      }
    }

    // 2. Return from lunch alarm (includes early-arrival bonus!)
    const expectedReturnMin = parseTimeToMinutes(todaySummary.expectedLunchEnd);
    if (
      settings.returnAlarmEnabled &&
      todayEntry.lunchStart &&
      !todayEntry.lunchEnd &&
      expectedReturnMin !== null &&
      currentMin >= expectedReturnMin &&
      currentMin <= expectedReturnMin + 10
    ) {
      const alarmId = `${todayKey}-lunchEnd-${todaySummary.expectedLunchEnd}`;
      const snoozeUntil = snoozeUntilRef.current[alarmId] ?? 0;
      if (!hasAlarmFired(alarmId) && nowMs >= snoozeUntil) {
        triggerAlarm(
          {
            kind: 'lunchEnd',
            title: `Hora de voltar do almoço (${todaySummary.expectedLunchEnd}).`,
            description:
              todaySummary.lunchBonusMinutes > 0
                ? `Seu intervalo estendido de +${todaySummary.lunchBonusMinutes} min terminou. Registre o retorno no ponto facial.`
                : 'Seu intervalo de almoço terminou. Registre o retorno no ponto facial.',
            actionLabel: 'Registrar Retorno Agora',
            actionField: 'lunchEnd',
            timeLabel: todaySummary.expectedLunchEnd,
          },
          alarmId
        );
        return;
      }
    }

    // 3. Clock-out alarm
    const expectedOutMin = parseTimeToMinutes(todaySummary.expectedClockOut);
    if (
      settings.clockOutAlarmEnabled &&
      todayEntry.lunchEnd &&
      !todayEntry.clockOut &&
      expectedOutMin !== null &&
      currentMin >= expectedOutMin &&
      currentMin <= expectedOutMin + 10
    ) {
      const alarmId = `${todayKey}-clockOut-${todaySummary.expectedClockOut}`;
      const snoozeUntil = snoozeUntilRef.current[alarmId] ?? 0;
      if (!hasAlarmFired(alarmId) && nowMs >= snoozeUntil) {
        triggerAlarm(
          {
            kind: 'clockOut',
            title: `Jornada diária concluída (${todaySummary.expectedClockOut}).`,
            description:
              'Você atingiu sua carga horária de hoje. Lembre-se de registrar a saída no ponto facial.',
            actionLabel: 'Registrar Saída Agora',
            actionField: 'clockOut',
            timeLabel: todaySummary.expectedClockOut!,
          },
          alarmId
        );
      }
    }
  }, [now, todayKey, todayEntry, todaySummary, settings, activeAlarm]);

  // Repeat alarm urgently every 4 seconds while overlay is active
  useEffect(() => {
    if (!activeAlarm) return;
    const id = window.setInterval(() => {
      void playAlarmSound(settingsRef.current.alarmTone, settingsRef.current.alarmVolume);
    }, 4000);
    return () => {
      window.clearInterval(id);
      stopAlarmSound();
    };
  }, [activeAlarm]);

  const persistEntry = useCallback(
    async (entry: TimeEntry, feedback: string) => {
      const normalized: TimeEntry = {
        ...entry,
        note: sanitizeNote(entry.note),
        updatedAtMs: Date.now(),
        pendingSync: Boolean(user && !navigator.onLine),
      };

      // Optimistic local save first (always works offline)
      setEntries((prev) => ({ ...prev, [normalized.date]: normalized }));
      showToast(feedback);

      if (user && navigator.onLine) {
        try {
          await upsertRemoteEntry(user.uid, normalized);
          setEntries((prev) =>
            prev[normalized.date]
              ? { ...prev, [normalized.date]: { ...prev[normalized.date], pendingSync: false } }
              : prev
          );
        } catch (err) {
          console.error('Failed to sync entry:', err);
          setSyncError(true);
          setEntries((prev) =>
            prev[normalized.date]
              ? { ...prev, [normalized.date]: { ...prev[normalized.date], pendingSync: true } }
              : prev
          );
        }
      } else if (user) {
        setEntries((prev) =>
          prev[normalized.date]
            ? { ...prev, [normalized.date]: { ...prev[normalized.date], pendingSync: true } }
            : prev
        );
      }
    },
    [user, showToast]
  );

  const handleOneTapPunch = useCallback(
    (field: PunchField) => {
      void unlockAudio();
      const timeNow = getLocalTimeString(new Date());
      const base = entriesRef.current[todayKey] ?? createEmptyEntry(todayKey);
      const updated: TimeEntry = {
        ...base,
        [field]: timeNow,
      };
      void persistEntry(updated, `${PUNCH_LABELS[field]} registrada às ${timeNow}.`);
    },
    [todayKey, persistEntry]
  );

  const handleSaveEntry = useCallback(
    (entry: TimeEntry) => {
      setEditorState(null);
      setSelectedMonth(getMonthKey(entry.date));
      void persistEntry(entry, 'Horários salvos com sucesso.');
    },
    [persistEntry]
  );

  const handleDeleteEntry = useCallback(
    async (dateKey: string) => {
      setEditorState(null);
      setEntries((prev) => {
        const next = { ...prev };
        delete next[dateKey];
        return next;
      });
      showToast('Registro excluído.');
      if (user && navigator.onLine) {
        try {
          await deleteRemoteEntry(user.uid, dateKey);
        } catch (err) {
          console.error('Delete remote failed:', err);
          setSyncError(true);
        }
      }
    },
    [user, showToast]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<WorkSettings>) => {
      setSettings((prev) => {
        const next = sanitizeSettings({ ...prev, ...patch });
        if (user) {
          setSettingsPending(true);
          if (settingsDebounceRef.current) {
            window.clearTimeout(settingsDebounceRef.current);
          }
          if (navigator.onLine) {
            settingsDebounceRef.current = window.setTimeout(async () => {
              try {
                await upsertRemoteSettings(user.uid, next);
                setSettingsPending(false);
              } catch (err) {
                console.error('Failed to save settings remotely:', err);
                setSyncError(true);
              }
            }, 1000);
          }
        }
        return next;
      });
    },
    [user]
  );

  const handleTestAlarm = useCallback(async () => {
    await unlockAudio();
    await playAlarmSound(settings.alarmTone, settings.alarmVolume);
    showToast('Alerta sonoro reproduzido.');
  }, [settings.alarmTone, settings.alarmVolume, showToast]);

  const handleRequestNotifications = useCallback(async () => {
    const result = await requestNotificationPermission();
    setNotificationPermission(result);
    if (result === 'granted') {
      showToast('Notificações do navegador ativadas.');
    }
  }, [showToast]);

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
      showToast('Conta Google conectada.');
    } catch (err) {
      console.error('Sign in failed:', err);
      showToast('Não foi possível entrar com a conta Google.');
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
      setSyncError(false);
      showToast('Sessão encerrada. Seus dados continuam salvos localmente.');
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const handleExportBackup = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      entries: Object.values(entries),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pontocerto-backup-${todayKey}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado.');
  }, [entries, settings, todayKey, showToast]);

  const handleImportBackup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as {
          settings?: Partial<WorkSettings>;
          entries?: TimeEntry[];
        };
        if (parsed.settings) {
          handleUpdateSettings(sanitizeSettings(parsed.settings));
        }
        if (Array.isArray(parsed.entries)) {
          const nextMap = { ...entriesRef.current };
          for (const item of parsed.entries) {
            if (!item || !isValidDateKey(item.date)) continue;
            nextMap[item.date] = {
              date: item.date,
              clockIn: typeof item.clockIn === 'string' ? item.clockIn : null,
              lunchStart: typeof item.lunchStart === 'string' ? item.lunchStart : null,
              lunchEnd: typeof item.lunchEnd === 'string' ? item.lunchEnd : null,
              clockOut: typeof item.clockOut === 'string' ? item.clockOut : null,
              note: typeof item.note === 'string' ? sanitizeNote(item.note) : '',
              updatedAtMs: Date.now(),
              pendingSync: Boolean(user),
            };
          }
          setEntries(nextMap);
          if (user && navigator.onLine) {
            void syncWithCloud(user.uid, true);
          }
        }
        showToast('Backup importado com sucesso.');
      } catch {
        showToast('Arquivo de backup inválido.');
      }
    },
    [handleUpdateSettings, user, syncWithCloud, showToast]
  );

  const handleAlarmAction = useCallback(
    (field: PunchField) => {
      stopAlarmSound();
      setActiveAlarm(null);
      handleOneTapPunch(field);
    },
    [handleOneTapPunch]
  );

  const handleAlarmSnooze = useCallback(() => {
    if (!activeAlarm) return;
    stopAlarmSound();
    const alarmId = `${todayKey}-${activeAlarm.kind}-${activeAlarm.timeLabel}`;
    snoozeUntilRef.current[alarmId] = Date.now() + 5 * 60 * 1000;
    setActiveAlarm(null);
    showToast('Alerta adiado por 5 minutos.');
  }, [activeAlarm, todayKey, showToast]);

  const handleExportPdfQuick = useCallback(() => {
    const summaryToExport = view === 'report' || view === 'history' ? selectedMonthSummary : currentMonthSummary;
    exportMonthlyReportPdf(summaryToExport, settings);
    showToast('Relatório mensal em PDF gerado.');
  }, [view, selectedMonthSummary, currentMonthSummary, settings, showToast]);

  return (
    <ErrorBoundary>
      <div className="min-h-dvh flex flex-col bg-[#F5F6F8] text-[#111827]">
        {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E4E7EC]">
          <div className="max-w-6xl mx-auto h-14 md:h-16 px-4 sm:px-6 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setView('today')}
              className="text-lg font-bold tracking-tight text-[#0F5156] whitespace-nowrap shrink-0 cursor-pointer"
            >
              PontoCerto
            </button>

            <nav
              aria-label="Navegação principal"
              className="hidden md:flex items-center gap-7 text-sm font-medium"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'text-[#0F5156] font-semibold underline underline-offset-8 decoration-2'
                        : 'text-[#475467] hover:text-[#111827]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={handleExportPdfQuick}
                className="inline-flex items-center gap-1.5 min-h-[38px] rounded-lg bg-[#0F5156] px-3.5 py-1.5 text-xs sm:text-sm font-medium text-white hover:bg-[#0B3E42] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                Exportar PDF
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12">
          {view === 'today' && (
            <TodayView
              now={now}
              nowMinutes={nowMinutes}
              todayEntry={todayEntry}
              todaySummary={todaySummary}
              monthSummary={currentMonthSummary}
              settings={settings}
              syncStatus={syncStatus}
              pendingCount={pendingCount}
              onOneTapPunch={handleOneTapPunch}
              onEditToday={() =>
                setEditorState({
                  entry: entries[todayKey] ?? createEmptyEntry(todayKey),
                  isNew: !entries[todayKey],
                })
              }
              onToggleLunchAlarm={() => {
                void unlockAudio();
                handleUpdateSettings({ lunchAlarmEnabled: !settings.lunchAlarmEnabled });
              }}
              onTestAlarm={() => void handleTestAlarm()}
              onGoToSync={() => setView('settings')}
            />
          )}

          {view === 'history' && (
            <HistoryView
              monthKey={selectedMonth}
              monthSummary={selectedMonthSummary}
              onChangeMonth={(delta) =>
                setSelectedMonth((prev) => shiftMonthKey(prev, delta))
              }
              onAddEntry={() =>
                setEditorState({
                  entry: createEmptyEntry(todayKey),
                  isNew: true,
                })
              }
              onEditEntry={(entry) =>
                setEditorState({
                  entry,
                  isNew: false,
                })
              }
            />
          )}

          {view === 'report' && (
            <ReportView
              monthKey={selectedMonth}
              monthSummary={selectedMonthSummary}
              settings={settings}
              onChangeMonth={(delta) =>
                setSelectedMonth((prev) => shiftMonthKey(prev, delta))
              }
              onOpenSettings={() => setView('settings')}
            />
          )}

          {view === 'settings' && (
            <SettingsView
              settings={settings}
              user={user}
              authBusy={authBusy}
              syncStatus={syncStatus}
              pendingCount={pendingCount}
              notificationPermission={notificationPermission}
              onUpdateSettings={handleUpdateSettings}
              onTestAlarm={() => void handleTestAlarm()}
              onRequestNotifications={() => void handleRequestNotifications()}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onManualSync={() => user && void syncWithCloud(user.uid, false)}
              onExportBackup={handleExportBackup}
              onImportBackup={(file) => void handleImportBackup(file)}
            />
          )}
        </main>

        {/* Mobile Bottom Tab Navigation (h-16 = 64px, well within 15% sticky cap) */}
        <nav
          aria-label="Navegação móvel"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E7EC] pb-safe"
        >
          <div className="grid grid-cols-4 h-16 items-center">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                    isActive ? 'text-[#0F5156] font-semibold' : 'text-[#475467]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] leading-none">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Non-intrusive offline indicator */}
        {!isOnline && (
          <div
            role="status"
            className="fixed bottom-20 md:bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-lg bg-[#92400E] px-3.5 py-2 text-xs font-medium text-white shadow-md"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Modo offline — registros salvos neste dispositivo</span>
          </div>
        )}

        {/* Action Toast */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 md:bottom-5 right-4 z-40 max-w-sm rounded-lg bg-[#111827] px-4 py-2.5 text-sm font-medium text-white shadow-lg"
          >
            {toastMessage}
          </div>
        )}

        {/* Entry Editor Modal */}
        {editorState && (
          <EntryEditorModal
            initialEntry={editorState.entry}
            settings={settings}
            isNew={editorState.isNew}
            onSave={handleSaveEntry}
            onDelete={
              !editorState.isNew
                ? (dateKey) => void handleDeleteEntry(dateKey)
                : undefined
            }
            onClose={() => setEditorState(null)}
          />
        )}

        {/* Sound Alarm Overlay */}
        {activeAlarm && (
          <AlarmOverlay
            alarm={activeAlarm}
            onAction={handleAlarmAction}
            onSnooze={handleAlarmSnooze}
            onDismiss={() => {
              stopAlarmSound();
              setActiveAlarm(null);
            }}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
