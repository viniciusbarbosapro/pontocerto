import {
  DEFAULT_SETTINGS,
  FIELD_CONSTRAINTS,
  type DaySummary,
  type MonthlySummary,
  type PunchField,
  type TimeEntry,
  type WorkSettings,
} from '../types/work';

export const PUNCH_LABELS: Record<PunchField, string> = {
  clockIn: 'Chegada',
  lunchStart: 'Entrada Almoço',
  lunchEnd: 'Volta Almoço',
  clockOut: 'Saída',
};

export const PUNCH_ACTION_LABELS: Record<PunchField, string> = {
  clockIn: 'Registrar Chegada',
  lunchStart: 'Ir para o Almoço',
  lunchEnd: 'Voltar do Almoço',
  clockOut: 'Registrar Saída',
};

export const PUNCH_ORDER: PunchField[] = ['clockIn', 'lunchStart', 'lunchEnd', 'clockOut'];

export function isValidDateKey(value: string): boolean {
  return value.length === 10 && FIELD_CONSTRAINTS.datePattern.test(value);
}

export function isValidTimeString(value: string): boolean {
  return value.length === 5 && FIELD_CONSTRAINTS.timePattern.test(value);
}

export function parseTimeToMinutes(time: string | null | undefined): number | null {
  if (!time || !isValidTimeString(time)) return null;
  const [hoursStr, minutesStr] = time.split(':');
  return Number(hoursStr) * 60 + Number(minutesStr);
}

export function formatMinutesToTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatDuration(totalMinutes: number, showSign = false): string {
  const rounded = Math.round(totalMinutes);
  const sign = rounded < 0 ? '-' : showSign && rounded > 0 ? '+' : '';
  const abs = Math.abs(rounded);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatMinutesHuman(totalMinutes: number): string {
  const abs = Math.abs(Math.round(totalMinutes));
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${String(minutes).padStart(2, '0')}min`;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalTimeString(date: Date = new Date()): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function getTargetWorkMinutes(settings: WorkSettings): number {
  const start = parseTimeToMinutes(settings.standardStart) ?? 8 * 60;
  const end = parseTimeToMinutes(settings.standardEnd) ?? 17 * 60;
  const lunch = Math.max(
    FIELD_CONSTRAINTS.minLunchMinutes,
    Math.min(FIELD_CONSTRAINTS.maxLunchMinutes, Math.round(settings.standardLunchMinutes))
  );
  const net = end - start - lunch;
  return net > 0 ? net : 480;
}

export function createEmptyEntry(date: string): TimeEntry {
  return {
    date,
    clockIn: null,
    lunchStart: null,
    lunchEnd: null,
    clockOut: null,
    note: '',
    updatedAtMs: Date.now(),
    pendingSync: false,
  };
}

export function sanitizeNote(note: string): string {
  return note.slice(0, FIELD_CONSTRAINTS.noteMaxLength);
}

export function sanitizeSettings(raw: Partial<WorkSettings>): WorkSettings {
  const standardLunchMinutes = Number.isFinite(raw.standardLunchMinutes)
    ? Math.max(
        FIELD_CONSTRAINTS.minLunchMinutes,
        Math.min(FIELD_CONSTRAINTS.maxLunchMinutes, Math.round(raw.standardLunchMinutes!))
      )
    : DEFAULT_SETTINGS.standardLunchMinutes;

  const alarmVolume = Number.isFinite(raw.alarmVolume)
    ? Math.max(
        FIELD_CONSTRAINTS.minAlarmVolume,
        Math.min(FIELD_CONSTRAINTS.maxAlarmVolume, Number(raw.alarmVolume!.toFixed(2)))
      )
    : DEFAULT_SETTINGS.alarmVolume;

  const alarmTone =
    raw.alarmTone === 'alarm' ||
    raw.alarmTone === 'bell' ||
    raw.alarmTone === 'beep' ||
    raw.alarmTone === 'chime'
      ? raw.alarmTone
      : DEFAULT_SETTINGS.alarmTone;

  return {
    employeeName: (raw.employeeName ?? DEFAULT_SETTINGS.employeeName).slice(
      0,
      FIELD_CONSTRAINTS.employeeNameMaxLength
    ),
    companyName: (raw.companyName ?? DEFAULT_SETTINGS.companyName).slice(
      0,
      FIELD_CONSTRAINTS.companyNameMaxLength
    ),
    roleTitle: (raw.roleTitle ?? DEFAULT_SETTINGS.roleTitle).slice(
      0,
      FIELD_CONSTRAINTS.roleTitleMaxLength
    ),
    standardStart: isValidTimeString(raw.standardStart ?? '')
      ? raw.standardStart!
      : DEFAULT_SETTINGS.standardStart,
    standardLunchStart: isValidTimeString(raw.standardLunchStart ?? '')
      ? raw.standardLunchStart!
      : DEFAULT_SETTINGS.standardLunchStart,
    standardLunchMinutes,
    standardEnd: isValidTimeString(raw.standardEnd ?? '')
      ? raw.standardEnd!
      : DEFAULT_SETTINGS.standardEnd,
    earlyArrivalAddsToLunch:
      typeof raw.earlyArrivalAddsToLunch === 'boolean'
        ? raw.earlyArrivalAddsToLunch
        : DEFAULT_SETTINGS.earlyArrivalAddsToLunch,
    lunchAlarmEnabled:
      typeof raw.lunchAlarmEnabled === 'boolean'
        ? raw.lunchAlarmEnabled
        : DEFAULT_SETTINGS.lunchAlarmEnabled,
    returnAlarmEnabled:
      typeof raw.returnAlarmEnabled === 'boolean'
        ? raw.returnAlarmEnabled
        : DEFAULT_SETTINGS.returnAlarmEnabled,
    clockOutAlarmEnabled:
      typeof raw.clockOutAlarmEnabled === 'boolean'
        ? raw.clockOutAlarmEnabled
        : DEFAULT_SETTINGS.clockOutAlarmEnabled,
    alarmTone,
    alarmVolume,
  };
}

export function validateEntryOrder(entry: TimeEntry): string | null {
  const cIn = parseTimeToMinutes(entry.clockIn);
  const lStart = parseTimeToMinutes(entry.lunchStart);
  const lEnd = parseTimeToMinutes(entry.lunchEnd);
  const cOut = parseTimeToMinutes(entry.clockOut);

  if (cIn !== null && lStart !== null && lStart < cIn) {
    return 'A entrada do almoço deve ser após a chegada.';
  }
  if (lStart !== null && lEnd !== null && lEnd < lStart) {
    return 'A volta do almoço deve ser após a saída para o almoço.';
  }
  if (lEnd !== null && cOut !== null && cOut < lEnd) {
    return 'A saída do expediente deve ser após a volta do almoço.';
  }
  if (cIn !== null && cOut !== null && cOut < cIn) {
    return 'A saída deve ser após a chegada.';
  }
  return null;
}

export function getNextPunchField(entry: TimeEntry): PunchField | null {
  if (!entry.clockIn) return 'clockIn';
  if (!entry.lunchStart) return 'lunchStart';
  if (!entry.lunchEnd) return 'lunchEnd';
  if (!entry.clockOut) return 'clockOut';
  return null;
}

/**
 * Core daily calculation engine.
 * Implements the user's exact rule:
 * Standard schedule 08:00 - 17:00 with 1h lunch (12:00 - 13:00).
 * Arriving early (e.g., 07:45 = 15 min before 08:00) adds those 15 minutes
 * to the allowed lunch break of that day (12:00 - 13:15 = 75 min).
 */
export function calculateDaySummary(
  entry: TimeEntry,
  settings: WorkSettings,
  referenceNowMinutes?: number
): DaySummary {
  const targetWorkMinutes = getTargetWorkMinutes(settings);
  const stdStart = parseTimeToMinutes(settings.standardStart) ?? 8 * 60;
  const stdLunchStart = parseTimeToMinutes(settings.standardLunchStart) ?? 12 * 60;
  const stdLunchDuration = Math.max(
    FIELD_CONSTRAINTS.minLunchMinutes,
    Math.min(FIELD_CONSTRAINTS.maxLunchMinutes, Math.round(settings.standardLunchMinutes))
  );

  const cIn = parseTimeToMinutes(entry.clockIn);
  const lStart = parseTimeToMinutes(entry.lunchStart);
  const lEnd = parseTimeToMinutes(entry.lunchEnd);
  const cOut = parseTimeToMinutes(entry.clockOut);

  const earlyMinutes = cIn !== null && cIn < stdStart ? stdStart - cIn : 0;
  const lateMinutes = cIn !== null && cIn > stdStart ? cIn - stdStart : 0;
  const lunchBonusMinutes = settings.earlyArrivalAddsToLunch ? earlyMinutes : 0;
  const allowedLunchMinutes = stdLunchDuration + lunchBonusMinutes;

  const expectedLunchStartMin = lStart ?? stdLunchStart;
  const expectedLunchEndMin = expectedLunchStartMin + allowedLunchMinutes;

  const expectedLunchStart = formatMinutesToTime(expectedLunchStartMin);
  const expectedLunchEnd = formatMinutesToTime(expectedLunchEndMin);

  const actualLunchMinutes =
    lStart !== null && lEnd !== null && lEnd >= lStart ? lEnd - lStart : null;

  // Dynamic predicted clock-out time so the worker hits targetWorkMinutes exactly
  let expectedClockOut: string | null = null;
  if (cIn !== null) {
    if (lEnd !== null && lStart !== null && lEnd >= lStart) {
      const morningWorked = lStart - cIn;
      const remaining = targetWorkMinutes - morningWorked;
      expectedClockOut = formatMinutesToTime(lEnd + remaining);
    } else if (lStart !== null) {
      const morningWorked = lStart - cIn;
      const remaining = targetWorkMinutes - morningWorked;
      expectedClockOut = formatMinutesToTime(lStart + allowedLunchMinutes + remaining);
    } else {
      expectedClockOut = formatMinutesToTime(cIn + targetWorkMinutes + allowedLunchMinutes);
    }
  }

  const validationError = validateEntryOrder(entry);
  const nextPunch = getNextPunchField(entry);

  let status: DaySummary['status'] = 'empty';
  if (cIn === null && lStart === null && lEnd === null && cOut === null) {
    status = 'empty';
  } else if (cIn !== null && lStart !== null && lEnd !== null && cOut !== null) {
    status = 'complete';
  } else if (cIn !== null && lStart === null && lEnd === null && cOut === null) {
    status = 'working';
  } else if (cIn !== null && lStart !== null && lEnd === null && cOut === null) {
    status = 'lunch';
  } else if (cIn !== null && lStart !== null && lEnd !== null && cOut === null) {
    status = 'returning';
  } else {
    status = 'partial';
  }

  let workedMinutes = 0;
  let isLiveEstimate = false;

  if (!validationError) {
    if (status === 'complete' && cIn !== null && lStart !== null && lEnd !== null && cOut !== null) {
      workedMinutes = lStart - cIn + (cOut - lEnd);
    } else if (cIn !== null && lStart === null && referenceNowMinutes !== undefined && referenceNowMinutes > cIn) {
      workedMinutes = referenceNowMinutes - cIn;
      isLiveEstimate = true;
    } else if (cIn !== null && lStart !== null && lEnd === null) {
      workedMinutes = Math.max(0, lStart - cIn);
    } else if (cIn !== null && lStart !== null && lEnd !== null && cOut === null) {
      const morning = Math.max(0, lStart - cIn);
      if (referenceNowMinutes !== undefined && referenceNowMinutes > lEnd) {
        workedMinutes = morning + (referenceNowMinutes - lEnd);
        isLiveEstimate = true;
      } else {
        workedMinutes = morning;
      }
    } else if (cIn !== null && cOut !== null && lStart === null && lEnd === null) {
      workedMinutes = Math.max(0, cOut - cIn);
    }
  }

  const balanceMinutes =
    status === 'complete' && !validationError ? workedMinutes - targetWorkMinutes : null;
  const overtimeMinutes = balanceMinutes !== null && balanceMinutes > 0 ? balanceMinutes : 0;
  const deficitMinutes = balanceMinutes !== null && balanceMinutes < 0 ? Math.abs(balanceMinutes) : 0;

  return {
    date: entry.date,
    status,
    targetWorkMinutes,
    earlyMinutes,
    lateMinutes,
    lunchBonusMinutes,
    allowedLunchMinutes,
    actualLunchMinutes,
    expectedLunchStart,
    expectedLunchEnd,
    expectedClockOut,
    workedMinutes,
    isLiveEstimate,
    balanceMinutes,
    overtimeMinutes,
    deficitMinutes,
    nextPunch,
    validationError,
  };
}

export function calculateMonthlySummary(
  entries: TimeEntry[],
  monthKey: string,
  settings: WorkSettings
): MonthlySummary {
  const monthEntries = entries
    .filter((entry) => entry.date.startsWith(monthKey))
    .sort((a, b) => a.date.localeCompare(b.date));

  const targetWorkMinutes = getTargetWorkMinutes(settings);
  let completeDays = 0;
  let incompleteDays = 0;
  let totalWorkedMinutes = 0;
  let totalOvertimeMinutes = 0;
  let totalDeficitMinutes = 0;
  let totalEarlyMinutesConverted = 0;
  let totalLateMinutes = 0;
  let incompleteLateMinutes = 0;

  const days = monthEntries.map((entry) => {
    const summary = calculateDaySummary(entry, settings);
    totalLateMinutes += summary.lateMinutes;
    if (summary.status === 'complete' && !summary.validationError) {
      completeDays += 1;
      totalWorkedMinutes += summary.workedMinutes;
      totalOvertimeMinutes += summary.overtimeMinutes;
      totalDeficitMinutes += summary.deficitMinutes;
      totalEarlyMinutesConverted += summary.lunchBonusMinutes;
    } else if (summary.status !== 'empty') {
      incompleteDays += 1;
      totalEarlyMinutesConverted += summary.lunchBonusMinutes;
      incompleteLateMinutes += summary.lateMinutes;
    }
    return { entry, summary };
  });

  const totalExpectedMinutes = completeDays * targetWorkMinutes;
  const netBalanceMinutes = totalWorkedMinutes - totalExpectedMinutes;
  const projectedNetBalanceMinutes = netBalanceMinutes - incompleteLateMinutes;
  const toCompensateMinutes = Math.max(0, -projectedNetBalanceMinutes);
  const averageDailyMinutes =
    completeDays > 0 ? Math.round(totalWorkedMinutes / completeDays) : 0;

  return {
    monthKey,
    totalDaysRecorded: monthEntries.filter((e) => e.clockIn || e.lunchStart || e.lunchEnd || e.clockOut).length,
    completeDays,
    incompleteDays,
    totalWorkedMinutes,
    totalExpectedMinutes,
    totalOvertimeMinutes,
    totalDeficitMinutes,
    netBalanceMinutes,
    totalEarlyMinutesConverted,
    totalLateMinutes,
    incompleteLateMinutes,
    projectedNetBalanceMinutes,
    toCompensateMinutes,
    averageDailyMinutes,
    days,
  };
}

export interface CompensationSplitPlan {
  days: number;
  extraMinutesPerDay: number;
  lastDayMinutes: number;
  suggestedExit: string;
}

/**
 * Generates practical ways to pay off pending compensation minutes
 * across 1 or more workdays (e.g., 40 min = 1 day at 17:40, 2 days at 17:20, 4 days at 17:10).
 */
export function calculateCompensationSplits(
  toCompensateMinutes: number,
  baseEndTime: string,
  dayOptions: number[] = [1, 2, 4]
): CompensationSplitPlan[] {
  const owed = Math.max(0, Math.round(toCompensateMinutes));
  if (owed === 0) return [];
  const baseEnd = parseTimeToMinutes(baseEndTime) ?? 17 * 60;

  const seen = new Set<string>();
  const plans: CompensationSplitPlan[] = [];

  for (const days of dayOptions) {
    if (days < 1 || days > owed) continue;
    const perDay = Math.ceil(owed / days);
    const key = `${days}-${perDay}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const lastDay = owed - perDay * (days - 1);
    plans.push({
      days,
      extraMinutesPerDay: perDay,
      lastDayMinutes: lastDay > 0 ? lastDay : perDay,
      suggestedExit: formatMinutesToTime(baseEnd + perDay),
    });
  }

  return plans;
}

/**
 * Computes the clock-out time required on a specific day to fully zero out
 * the month's pending compensation balance in one single shift.
 */
export function getExitTimeToZeroMonth(
  todaySummary: DaySummary,
  monthSummary: MonthlySummary,
  standardEnd: string
): string | null {
  if (todaySummary.status === 'complete' || monthSummary.toCompensateMinutes <= 0) {
    return null;
  }
  const baseEnd =
    parseTimeToMinutes(todaySummary.expectedClockOut) ??
    parseTimeToMinutes(standardEnd) ??
    17 * 60;
  const otherIncompleteLate = Math.max(
    0,
    monthSummary.incompleteLateMinutes - todaySummary.lateMinutes
  );
  const delta = otherIncompleteLate - monthSummary.netBalanceMinutes;
  return formatMinutesToTime(baseEnd + delta);
}

export function formatDateLongPtBr(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDateShortPtBr(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export function formatWeekdayShortPtBr(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const label = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(date);
  return label.replace('.', '');
}

export function formatMonthLabelPtBr(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  const text = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d + deltaDays);
  return getLocalDateKey(date);
}
