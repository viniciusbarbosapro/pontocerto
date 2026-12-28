export type PunchField = 'clockIn' | 'lunchStart' | 'lunchEnd' | 'clockOut';

export type AlarmTone = 'alarm' | 'bell' | 'beep' | 'chime';

export type AppView = 'today' | 'history' | 'report' | 'settings';

export type SyncStatus = 'local' | 'synced' | 'syncing' | 'pending' | 'offline' | 'error';

export interface TimeEntry {
  date: string; // YYYY-MM-DD
  clockIn: string | null; // HH:MM
  lunchStart: string | null; // HH:MM
  lunchEnd: string | null; // HH:MM
  clockOut: string | null; // HH:MM
  note: string;
  updatedAtMs: number;
  pendingSync?: boolean;
  syncedToUid?: string;
}

export interface WorkSettings {
  employeeName: string;
  companyName: string;
  roleTitle: string;
  standardStart: string; // default "08:00"
  standardLunchStart: string; // default "12:00"
  standardLunchMinutes: number; // default 60
  standardEnd: string; // default "17:00"
  earlyArrivalAddsToLunch: boolean; // default true
  lunchAlarmEnabled: boolean; // default true
  returnAlarmEnabled: boolean; // default true
  clockOutAlarmEnabled: boolean; // default false
  alarmTone: AlarmTone; // default "alarm"
  alarmVolume: number; // 0.1 to 1.0, default 1.0
}

export const DEFAULT_SETTINGS: WorkSettings = {
  employeeName: '',
  companyName: '',
  roleTitle: '',
  standardStart: '08:00',
  standardLunchStart: '12:00',
  standardLunchMinutes: 60,
  standardEnd: '17:00',
  earlyArrivalAddsToLunch: true,
  lunchAlarmEnabled: true,
  returnAlarmEnabled: true,
  clockOutAlarmEnabled: false,
  alarmTone: 'alarm',
  alarmVolume: 1.0,
};

export interface DaySummary {
  date: string;
  status: 'empty' | 'working' | 'lunch' | 'returning' | 'complete' | 'partial';
  targetWorkMinutes: number;
  earlyMinutes: number; // minutes arrived before standardStart (0 if on time or late)
  lateMinutes: number; // minutes arrived after standardStart (0 if on time or early)
  lunchBonusMinutes: number; // extra lunch minutes earned from early arrival
  allowedLunchMinutes: number; // standardLunchMinutes + lunchBonusMinutes
  actualLunchMinutes: number | null; // lunchEnd - lunchStart
  expectedLunchStart: string; // e.g., "12:00"
  expectedLunchEnd: string; // e.g., "13:15"
  expectedClockOut: string | null; // dynamic predicted end of day
  workedMinutes: number; // finalized or live up to reference time
  isLiveEstimate: boolean;
  balanceMinutes: number | null; // workedMinutes - targetWorkMinutes (only when complete)
  overtimeMinutes: number; // max(0, balanceMinutes)
  deficitMinutes: number; // max(0, -balanceMinutes)
  nextPunch: PunchField | null;
  validationError: string | null;
}

export interface MonthlySummary {
  monthKey: string; // YYYY-MM
  totalDaysRecorded: number;
  completeDays: number;
  incompleteDays: number;
  totalWorkedMinutes: number;
  totalExpectedMinutes: number;
  totalOvertimeMinutes: number;
  totalDeficitMinutes: number;
  netBalanceMinutes: number;
  totalEarlyMinutesConverted: number;
  totalLateMinutes: number; // sum of lateMinutes across recorded days in the month
  incompleteLateMinutes: number; // lateMinutes from days not yet clocked out
  projectedNetBalanceMinutes: number; // netBalanceMinutes - incompleteLateMinutes
  toCompensateMinutes: number; // max(0, -projectedNetBalanceMinutes) — minutes owed to zero the calculator
  averageDailyMinutes: number;
  days: Array<{
    entry: TimeEntry;
    summary: DaySummary;
  }>;
}

export const FIELD_CONSTRAINTS = {
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  timePattern: /^([01]\d|2[0-3]):[0-5]\d$/,
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  noteMaxLength: 240,
  employeeNameMaxLength: 100,
  companyNameMaxLength: 100,
  roleTitleMaxLength: 80,
  minLunchMinutes: 15,
  maxLunchMinutes: 240,
  minAlarmVolume: 0.1,
  maxAlarmVolume: 1.0,
} as const;
