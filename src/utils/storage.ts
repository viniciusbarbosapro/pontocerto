import { DEFAULT_SETTINGS, type TimeEntry, type WorkSettings } from '../types/work';
import { isValidDateKey, sanitizeNote, sanitizeSettings } from './timeCalc';

const ENTRIES_KEY = 'pontocerto_entries_v1';
const SETTINGS_KEY = 'pontocerto_settings_v1';
const ALARM_LOG_KEY = 'pontocerto_alarm_log_v1';
const SETTINGS_PENDING_KEY = 'pontocerto_settings_pending_v1';

export function loadLocalEntries(): Record<string, TimeEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ENTRIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<TimeEntry>>;
    const result: Record<string, TimeEntry> = {};
    for (const [dateKey, item] of Object.entries(parsed)) {
      if (!isValidDateKey(dateKey) || !item) continue;
      result[dateKey] = {
        date: dateKey,
        clockIn: typeof item.clockIn === 'string' ? item.clockIn : null,
        lunchStart: typeof item.lunchStart === 'string' ? item.lunchStart : null,
        lunchEnd: typeof item.lunchEnd === 'string' ? item.lunchEnd : null,
        clockOut: typeof item.clockOut === 'string' ? item.clockOut : null,
        note: typeof item.note === 'string' ? sanitizeNote(item.note) : '',
        updatedAtMs: typeof item.updatedAtMs === 'number' ? item.updatedAtMs : Date.now(),
        pendingSync: Boolean(item.pendingSync),
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function saveLocalEntries(entries: Record<string, TimeEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ENTRIES_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalSettings(): WorkSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return sanitizeSettings(JSON.parse(raw) as Partial<WorkSettings>);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalSettings(settings: WorkSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettingsPendingFlag(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(SETTINGS_PENDING_KEY) === '1';
}

export function saveSettingsPendingFlag(pending: boolean): void {
  if (typeof window === 'undefined') return;
  if (pending) {
    localStorage.setItem(SETTINGS_PENDING_KEY, '1');
  } else {
    localStorage.removeItem(SETTINGS_PENDING_KEY);
  }
}

export function hasAlarmFired(alarmId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = localStorage.getItem(ALARM_LOG_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(map[alarmId]);
  } catch {
    return false;
  }
}

export function markAlarmFired(alarmId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(ALARM_LOG_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    map[alarmId] = true;
    // Keep only recent 40 alarm keys
    const keys = Object.keys(map);
    if (keys.length > 40) {
      for (const k of keys.slice(0, keys.length - 40)) {
        delete map[k];
      }
    }
    localStorage.setItem(ALARM_LOG_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}
