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
  formatFirestoreErrorMessage,
  signInWithGoogle,
  signOutUser,
  subscribeUserEntries,
  subscribeUserSettings,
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
  loadSettingsOwnerUid,
  loadSettingsPendingFlag,
  loadSettingsUpdatedAtMs,
  markAlarmFired,
  saveLocalEntries,
  saveLocalSettings,
  saveSettingsOwnerUid,
  saveSettingsPendingFlag,
  saveSettingsUpdatedAtMs,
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

function formatGoogleAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domínio não autorizado no Firebase (${hostname || 'domínio atual'}). Adicione-o em Authentication → Configurações → Domínios autorizados.`;
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'A janela de login foi fechada antes de concluir.';
    case 'auth/network-request-failed':
      return 'Sem conexão com a internet para entrar com a conta Google.';
    case 'auth/operation-not-allowed':
      return 'O login com Google não está ativado no Firebase Authentication.';
    case 'auth/configuration-not-found':
      return 'Configuração de login não encontrada no Firebase Authentication.';
    case 'auth/invalid-api-key':
      return 'Chave da API do Firebase inválida neste deploy.';
    default:
      return code
        ? `Não foi possível entrar com a conta Google (${code}).`
        : 'Não foi possível entrar com a conta Google.';
  }
}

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
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);
  const [cloudEntryCount, setCloudEntryCount] = useState<number | null>(null);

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
  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const settingsDebounceRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const knownRemoteDatesRef = useRef<Set<string>>(new Set());
  const remoteSettingsExistsRef = useRef<boolean>(false);
  const uploadingDatesRef = useRef<Set<string>>(new Set());
  const uploadingSettingsRef = useRef<boolean>(false);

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
      if (nextUser) setAuthError(null);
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

  const localEntryCount = useMemo(
    () => Object.keys(entries).length,
    [entries]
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

  // Helper to upload a batch of entries without duplicate in-flight writes
  const pushEntriesToCloud = useCallback(
    async (uid: string, list: TimeEntry[]) => {
      const toPush = list.filter(
        (item) => isValidDateKey(item.date) && !uploadingDatesRef.current.has(item.date)
      );
      if (toPush.length === 0 || !navigator.onLine) return 0;

      for (const item of toPush) uploadingDatesRef.current.add(item.date);
      setSyncing(true);
      let uploaded = 0;
      let firstError: unknown = null;
      try {
        for (const item of toPush) {
          try {
            await upsertRemoteEntry(uid, item, knownRemoteDatesRef.current.has(item.date));
            knownRemoteDatesRef.current.add(item.date);
            setCloudEntryCount(knownRemoteDatesRef.current.size);
            uploaded += 1;
            setEntries((prev) => {
              const current = prev[item.date];
              if (!current || current.updatedAtMs !== item.updatedAtMs) return prev;
              return {
                ...prev,
                [item.date]: {
                  ...current,
                  pendingSync: false,
                  syncedToUid: uid,
                },
              };
            });
          } catch (entryErr) {
            console.error(`Failed to push entry ${item.date}:`, entryErr);
            if (!firstError) firstError = entryErr;
          }
        }
        if (firstError) {
          setSyncError(true);
          setSyncErrorMessage(formatFirestoreErrorMessage(firstError));
        } else {
          setSyncError(false);
          setSyncErrorMessage(null);
        }
        return uploaded;
      } finally {
        for (const item of toPush) uploadingDatesRef.current.delete(item.date);
        setSyncing(false);
      }
    },
    []
  );

  // Helper to flush local settings to Firestore immediately
  const flushSettingsToCloud = useCallback(async (uid: string, nextSettings?: WorkSettings) => {
    if (settingsDebounceRef.current) {
      window.clearTimeout(settingsDebounceRef.current);
      settingsDebounceRef.current = null;
    }
    if (!navigator.onLine || uploadingSettingsRef.current) return;
    uploadingSettingsRef.current = true;
    const payload = nextSettings ?? settingsRef.current;
    try {
      await upsertRemoteSettings(uid, payload, remoteSettingsExistsRef.current);
      remoteSettingsExistsRef.current = true;
      saveSettingsOwnerUid(uid);
      saveSettingsUpdatedAtMs(0);
      setSettingsPending(false);
      setSyncError(false);
      setSyncErrorMessage(null);
    } catch (err) {
      console.error('Failed to save settings remotely:', err);
      setSyncError(true);
      setSyncErrorMessage(formatFirestoreErrorMessage(err));
    } finally {
      uploadingSettingsRef.current = false;
    }
  }, []);

  // Reconcile remote entries snapshot with local state (including pre-login records)
  const reconcileEntriesSnapshot = useCallback(
    (uid: string, remoteMap: Record<string, TimeEntry>, fromCache: boolean) => {
      if (!fromCache) {
        knownRemoteDatesRef.current = new Set(Object.keys(remoteMap));
        setCloudEntryCount(knownRemoteDatesRef.current.size);
      } else {
        for (const k of Object.keys(remoteMap)) knownRemoteDatesRef.current.add(k);
      }

      const currentLocal = entriesRef.current;
      const merged: Record<string, TimeEntry> = { ...remoteMap };
      const toUpload: TimeEntry[] = [];

      for (const [dateKey, local] of Object.entries(currentLocal)) {
        const remote = remoteMap[dateKey];
        const belongsToCurrentOrLocal = !local.syncedToUid || local.syncedToUid === uid;

        if (!remote) {
          if (local.pendingSync && belongsToCurrentOrLocal) {
            merged[dateKey] = local;
            if (!fromCache) toUpload.push(local);
          } else if (!local.syncedToUid) {
            // Created before signing in — auto-upload to cloud!
            merged[dateKey] = local;
            if (!fromCache) toUpload.push(local);
          } else if (fromCache && local.syncedToUid === uid) {
            // Wait for authoritative server snapshot before pruning
            merged[dateKey] = local;
          }
          // Otherwise deleted remotely on another device (or belongs to another account)
        } else {
          const localIsNewerPending =
            local.pendingSync && belongsToCurrentOrLocal && local.updatedAtMs >= remote.updatedAtMs;
          const localIsNewerPreLogin =
            !local.syncedToUid && local.updatedAtMs > remote.updatedAtMs;

          if (localIsNewerPending || localIsNewerPreLogin) {
            merged[dateKey] = local;
            if (!fromCache) toUpload.push(local);
          }
        }
      }

      const prevKeys = Object.keys(currentLocal);
      const nextKeys = Object.keys(merged);
      const hasDiff =
        prevKeys.length !== nextKeys.length ||
        nextKeys.some((k) => {
          const a = currentLocal[k];
          const b = merged[k];
          if (!a || !b) return true;
          return (
            a.clockIn !== b.clockIn ||
            a.lunchStart !== b.lunchStart ||
            a.lunchEnd !== b.lunchEnd ||
            a.clockOut !== b.clockOut ||
            a.note !== b.note ||
            Boolean(a.pendingSync) !== Boolean(b.pendingSync) ||
            a.syncedToUid !== b.syncedToUid
          );
        });

      if (hasDiff) {
        setEntries(merged);
      }

      if (!fromCache && navigator.onLine && toUpload.length > 0) {
        void pushEntriesToCloud(uid, toUpload);
      }
    },
    [pushEntriesToCloud]
  );

  // Full bi-directional sync (manual button or reconnect refresh)
  const syncWithCloud = useCallback(
    async (uid: string, quiet = false) => {
      if (!navigator.onLine) return;
      setSyncing(true);
      setSyncError(false);
      setSyncErrorMessage(null);
      try {
        // 1. Pull authoritative remote entries and detect missing/newer local entries
        const remoteMap = await fetchUserEntries(uid);
        knownRemoteDatesRef.current = new Set(Object.keys(remoteMap));
        setCloudEntryCount(knownRemoteDatesRef.current.size);

        const localMap = entriesRef.current;
        const toUpload: TimeEntry[] = [];
        const merged: Record<string, TimeEntry> = { ...remoteMap };

        for (const [dateKey, local] of Object.entries(localMap)) {
          const remote = remoteMap[dateKey];
          const belongsToCurrentOrLocal = !local.syncedToUid || local.syncedToUid === uid;
          if (!remote) {
            if ((local.pendingSync && belongsToCurrentOrLocal) || !local.syncedToUid) {
              merged[dateKey] = local;
              toUpload.push(local);
            }
          } else if (
            (local.pendingSync && belongsToCurrentOrLocal && local.updatedAtMs >= remote.updatedAtMs) ||
            (!local.syncedToUid && local.updatedAtMs > remote.updatedAtMs)
          ) {
            merged[dateKey] = local;
            toUpload.push(local);
          }
        }

        let uploadedCount = 0;
        let firstUploadError: unknown = null;
        for (const item of toUpload) {
          try {
            await upsertRemoteEntry(uid, item, knownRemoteDatesRef.current.has(item.date));
            knownRemoteDatesRef.current.add(item.date);
            merged[item.date] = { ...item, pendingSync: false, syncedToUid: uid };
            uploadedCount += 1;
          } catch (entryErr) {
            console.error(`Sync push failed for ${item.date}:`, entryErr);
            if (!firstUploadError) firstUploadError = entryErr;
          }
        }
        setCloudEntryCount(knownRemoteDatesRef.current.size);
        setEntries(merged);
        if (firstUploadError) {
          throw firstUploadError;
        }

        // 2. Sync settings bi-directionally
        const remoteSettingsSnap = await fetchUserSettings(uid);
        remoteSettingsExistsRef.current = Boolean(remoteSettingsSnap);
        const localPending = loadSettingsPendingFlag();
        const localUpdatedAt = loadSettingsUpdatedAtMs();
        const localOwner = loadSettingsOwnerUid();

        if (
          !remoteSettingsSnap ||
          localPending ||
          (localOwner === null && localUpdatedAt > remoteSettingsSnap.updatedAtMs)
        ) {
          await upsertRemoteSettings(uid, settingsRef.current, Boolean(remoteSettingsSnap));
          remoteSettingsExistsRef.current = true;
          saveSettingsOwnerUid(uid);
          saveSettingsUpdatedAtMs(0);
          setSettingsPending(false);
        } else {
          setSettings(remoteSettingsSnap.settings);
          saveSettingsOwnerUid(uid);
          saveSettingsUpdatedAtMs(0);
          setSettingsPending(false);
        }

        if (!quiet) {
          showToast(
            uploadedCount > 0
              ? `${uploadedCount} registro(s) sincronizado(s) com a nuvem.`
              : `Sincronizado (${knownRemoteDatesRef.current.size} na nuvem).`
          );
        }
      } catch (err) {
        console.error('Sync failed:', err);
        setSyncError(true);
        setSyncErrorMessage(formatFirestoreErrorMessage(err));
        if (!quiet) {
          showToast(formatFirestoreErrorMessage(err));
        }
      } finally {
        setSyncing(false);
      }
    },
    [showToast]
  );

  // Real-time Firestore listeners (auto-sync across desktop, Windows PWA, and mobile!)
  useEffect(() => {
    if (!authReady || !user) {
      knownRemoteDatesRef.current = new Set();
      remoteSettingsExistsRef.current = false;
      setCloudEntryCount(null);
      return;
    }

    const uid = user.uid;
    const unsubEntries = subscribeUserEntries(
      uid,
      (remoteMap, fromCache) => {
        if (!fromCache) {
          setSyncError(false);
          setSyncErrorMessage(null);
        }
        reconcileEntriesSnapshot(uid, remoteMap, fromCache);
      },
      (message) => {
        setSyncError(true);
        setSyncErrorMessage(message);
      }
    );

    const unsubSettings = subscribeUserSettings(
      uid,
      (remoteSnap, fromCache) => {
        remoteSettingsExistsRef.current = Boolean(remoteSnap);
        // Never overwrite an active local settings edit waiting to flush
        if (settingsDebounceRef.current !== null) return;

        const localPending = loadSettingsPendingFlag();
        const localUpdatedAt = loadSettingsUpdatedAtMs();
        const localOwner = loadSettingsOwnerUid();

        if (!remoteSnap) {
          if (!fromCache && navigator.onLine) {
            void flushSettingsToCloud(uid);
          }
          return;
        }

        const localIsNewerPreLogin =
          localOwner === null && localUpdatedAt > remoteSnap.updatedAtMs;

        if (!fromCache && navigator.onLine && (localPending || localIsNewerPreLogin)) {
          void flushSettingsToCloud(uid);
        } else if (!localPending) {
          setSettings((prev) => {
            const next = remoteSnap.settings;
            const changed = JSON.stringify(prev) !== JSON.stringify(next);
            return changed ? next : prev;
          });
          saveSettingsOwnerUid(uid);
          saveSettingsUpdatedAtMs(0);
        }
      },
      (message) => {
        setSyncError(true);
        setSyncErrorMessage(message);
      }
    );

    return () => {
      unsubEntries();
      unsubSettings();
    };
  }, [authReady, user, reconcileEntriesSnapshot, flushSettingsToCloud]);

  // Flush pending local changes when returning online or focusing the app / leaving tab
  useEffect(() => {
    if (!authReady || !user) return;
    if (isOnline) {
      const pendingEntries = Object.values(entriesRef.current).filter(
        (item) => (item.pendingSync && (!item.syncedToUid || item.syncedToUid === user.uid)) || !item.syncedToUid
      );
      if (pendingEntries.length > 0) {
        void pushEntriesToCloud(user.uid, pendingEntries);
      }
      if (loadSettingsPendingFlag()) {
        void flushSettingsToCloud(user.uid);
      }
    }
  }, [authReady, user, isOnline, pushEntriesToCloud, flushSettingsToCloud]);

  useEffect(() => {
    const flushNow = () => {
      const activeUser = userRef.current;
      if (!activeUser || !navigator.onLine) return;
      if (settingsDebounceRef.current !== null || loadSettingsPendingFlag()) {
        void flushSettingsToCloud(activeUser.uid);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      } else if (document.visibilityState === 'visible') {
        const activeUser = userRef.current;
        if (!activeUser || !navigator.onLine) return;
        const pendingEntries = Object.values(entriesRef.current).filter(
          (item) =>
            (item.pendingSync && (!item.syncedToUid || item.syncedToUid === activeUser.uid)) ||
            !item.syncedToUid
        );
        if (pendingEntries.length > 0) {
          void pushEntriesToCloud(activeUser.uid, pendingEntries);
        }
        if (loadSettingsPendingFlag()) {
          void flushSettingsToCloud(activeUser.uid);
        }
      }
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushSettingsToCloud, pushEntriesToCloud]);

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
        pendingSync: Boolean(user),
        syncedToUid: user?.uid,
      };

      // Optimistic local save first (always works offline)
      setEntries((prev) => ({ ...prev, [normalized.date]: normalized }));
      showToast(feedback);

      if (user && navigator.onLine) {
        await pushEntriesToCloud(user.uid, [normalized]);
      }
    },
    [user, showToast, pushEntriesToCloud]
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
      knownRemoteDatesRef.current.delete(dateKey);
      setEntries((prev) => {
        const next = { ...prev };
        delete next[dateKey];
        return next;
      });
      showToast('Registro excluído.');
      if (user && navigator.onLine) {
        try {
          await deleteRemoteEntry(user.uid, dateKey);
          setCloudEntryCount(knownRemoteDatesRef.current.size);
          setSyncError(false);
          setSyncErrorMessage(null);
        } catch (err) {
          console.error('Delete remote failed:', err);
          setSyncError(true);
          setSyncErrorMessage(formatFirestoreErrorMessage(err));
        }
      }
    },
    [user, showToast]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<WorkSettings>) => {
      const nowMs = Date.now();
      saveSettingsUpdatedAtMs(nowMs);
      saveSettingsOwnerUid(user?.uid ?? null);
      setSettings((prev) => {
        const next = sanitizeSettings({ ...prev, ...patch });
        if (user) {
          setSettingsPending(true);
          if (settingsDebounceRef.current) {
            window.clearTimeout(settingsDebounceRef.current);
          }
          if (navigator.onLine) {
            settingsDebounceRef.current = window.setTimeout(() => {
              void flushSettingsToCloud(user.uid, next);
            }, 600);
          }
        }
        return next;
      });
    },
    [user, flushSettingsToCloud]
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
    setAuthError(null);
    try {
      await signInWithGoogle();
      setAuthError(null);
      showToast('Conta Google conectada.');
    } catch (err) {
      console.error('Sign in failed:', err);
      const message = formatGoogleAuthError(err);
      setAuthError(message);
      showToast(message);
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      if (user && navigator.onLine && (settingsDebounceRef.current !== null || loadSettingsPendingFlag())) {
        await flushSettingsToCloud(user.uid);
      }
      await signOutUser();
      setAuthError(null);
      setSyncError(false);
      setSyncErrorMessage(null);
      showToast('Sessão encerrada. Seus dados continuam salvos localmente.');
    } finally {
      setAuthBusy(false);
    }
  }, [user, flushSettingsToCloud, showToast]);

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
              syncedToUid: user?.uid,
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
              authError={authError}
              syncStatus={syncStatus}
              syncErrorMessage={syncErrorMessage}
              pendingCount={pendingCount}
              localEntryCount={localEntryCount}
              cloudEntryCount={cloudEntryCount}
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
