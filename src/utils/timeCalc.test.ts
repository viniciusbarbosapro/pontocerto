import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, type TimeEntry } from '../types/work';
import {
  calculateCompensationSplits,
  calculateDaySummary,
  calculateMonthlySummary,
  formatDuration,
  formatMinutesHuman,
  formatMinutesToTime,
  getExitTimeToZeroMonth,
  getTargetWorkMinutes,
  isValidTimeString,
  validateEntryOrder,
} from './timeCalc';

function makeEntry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    date: '2026-12-28',
    clockIn: null,
    lunchStart: null,
    lunchEnd: null,
    clockOut: null,
    note: '',
    updatedAtMs: 0,
    ...overrides,
  };
}

test('target work minutes for default 08:00-17:00 with 60min lunch is 480', () => {
  assert.equal(getTargetWorkMinutes(DEFAULT_SETTINGS), 480);
});

test('standard day 08:00 - 12:00 / 13:00 - 17:00 has 0 bonus, 8h worked, 0 balance', () => {
  const summary = calculateDaySummary(
    makeEntry({
      clockIn: '08:00',
      lunchStart: '12:00',
      lunchEnd: '13:00',
      clockOut: '17:00',
    }),
    DEFAULT_SETTINGS
  );
  assert.equal(summary.earlyMinutes, 0);
  assert.equal(summary.lunchBonusMinutes, 0);
  assert.equal(summary.allowedLunchMinutes, 60);
  assert.equal(summary.actualLunchMinutes, 60);
  assert.equal(summary.expectedLunchEnd, '13:00');
  assert.equal(summary.workedMinutes, 480);
  assert.equal(summary.balanceMinutes, 0);
  assert.equal(summary.overtimeMinutes, 0);
  assert.equal(summary.deficitMinutes, 0);
  assert.equal(summary.status, 'complete');
});

test('user example: arriving at 07:45 adds 15 min to lunch (12:00 - 13:15) and balances at 17:00', () => {
  const partial = calculateDaySummary(
    makeEntry({ clockIn: '07:45' }),
    DEFAULT_SETTINGS,
    10 * 60
  );
  assert.equal(partial.earlyMinutes, 15);
  assert.equal(partial.lunchBonusMinutes, 15);
  assert.equal(partial.allowedLunchMinutes, 75);
  assert.equal(partial.expectedLunchStart, '12:00');
  assert.equal(partial.expectedLunchEnd, '13:15');
  assert.equal(partial.expectedClockOut, '17:00');
  assert.equal(partial.workedMinutes, 135);
  assert.equal(partial.isLiveEstimate, true);
  assert.equal(partial.nextPunch, 'lunchStart');

  const completed = calculateDaySummary(
    makeEntry({
      clockIn: '07:45',
      lunchStart: '12:00',
      lunchEnd: '13:15',
      clockOut: '17:00',
    }),
    DEFAULT_SETTINGS
  );
  assert.equal(completed.actualLunchMinutes, 75);
  assert.equal(completed.workedMinutes, 480);
  assert.equal(completed.balanceMinutes, 0);
});

test('disabling earlyArrivalAddsToLunch keeps 60min lunch and shifts expected clockOut earlier', () => {
  const summary = calculateDaySummary(
    makeEntry({ clockIn: '07:45' }),
    { ...DEFAULT_SETTINGS, earlyArrivalAddsToLunch: false }
  );
  assert.equal(summary.earlyMinutes, 15);
  assert.equal(summary.lunchBonusMinutes, 0);
  assert.equal(summary.allowedLunchMinutes, 60);
  assert.equal(summary.expectedLunchEnd, '13:00');
  assert.equal(summary.expectedClockOut, '16:45');
});

test('overtime day computes positive overtime minutes', () => {
  const summary = calculateDaySummary(
    makeEntry({
      clockIn: '07:45',
      lunchStart: '12:00',
      lunchEnd: '13:00',
      clockOut: '17:30',
    }),
    DEFAULT_SETTINGS
  );
  // 07:45 -> 12:00 (255) + 13:00 -> 17:30 (270) = 525
  assert.equal(summary.workedMinutes, 525);
  assert.equal(summary.balanceMinutes, 45);
  assert.equal(summary.overtimeMinutes, 45);
  assert.equal(summary.deficitMinutes, 0);
  assert.equal(formatDuration(summary.balanceMinutes!, true), '+00:45');
});

test('late arrival never reduces lunch below standard and computes deficit properly', () => {
  const summary = calculateDaySummary(
    makeEntry({
      clockIn: '08:15',
      lunchStart: '12:00',
      lunchEnd: '13:00',
      clockOut: '16:45',
    }),
    DEFAULT_SETTINGS
  );
  assert.equal(summary.earlyMinutes, 0);
  assert.equal(summary.lunchBonusMinutes, 0);
  assert.equal(summary.allowedLunchMinutes, 60);
  assert.equal(summary.workedMinutes, 450);
  assert.equal(summary.balanceMinutes, -30);
  assert.equal(summary.deficitMinutes, 30);
  assert.equal(formatDuration(summary.balanceMinutes!, true), '-00:30');
});

test('monthly summary aggregates complete days, overtime, deficit, and early minutes', () => {
  const entries: TimeEntry[] = [
    makeEntry({ date: '2026-12-01', clockIn: '07:45', lunchStart: '12:00', lunchEnd: '13:15', clockOut: '17:00' }),
    makeEntry({ date: '2026-12-02', clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '18:00' }),
    makeEntry({ date: '2026-12-03', clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '16:30' }),
    makeEntry({ date: '2026-12-04', clockIn: '07:50' }), // incomplete
    makeEntry({ date: '2026-11-30', clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '17:00' }), // other month
  ];

  const monthly = calculateMonthlySummary(entries, '2026-12', DEFAULT_SETTINGS);
  assert.equal(monthly.totalDaysRecorded, 4);
  assert.equal(monthly.completeDays, 3);
  assert.equal(monthly.incompleteDays, 1);
  assert.equal(monthly.totalWorkedMinutes, 480 + 540 + 450);
  assert.equal(monthly.totalExpectedMinutes, 1440);
  assert.equal(monthly.totalOvertimeMinutes, 60);
  assert.equal(monthly.totalDeficitMinutes, 30);
  assert.equal(monthly.netBalanceMinutes, 30);
  assert.equal(monthly.totalEarlyMinutesConverted, 25); // 15 + 10
});

test('validation rejects out-of-order punches and invalid time formats', () => {
  assert.ok(validateEntryOrder(makeEntry({ clockIn: '09:00', lunchStart: '08:30' })));
  assert.ok(validateEntryOrder(makeEntry({ clockIn: '08:00', lunchStart: '12:00', lunchEnd: '11:50' })));
  assert.equal(validateEntryOrder(makeEntry({ clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '17:00' })), null);
  assert.equal(isValidTimeString('07:45'), true);
  assert.equal(isValidTimeString('24:00'), false);
  assert.equal(isValidTimeString('7:45'), false);
  assert.equal(formatMinutesToTime(13 * 60 + 15), '13:15');
  assert.equal(formatMinutesHuman(75), '1h 15min');
  assert.equal(formatMinutesHuman(15), '15 min');
});

test('user example: arriving at 08:40 creates +40 min to compensate and suggests 17:40 exit', () => {
  const today = makeEntry({ date: '2026-12-28', clockIn: '08:40' });
  const daySummary = calculateDaySummary(today, DEFAULT_SETTINGS);
  assert.equal(daySummary.lateMinutes, 40);
  assert.equal(daySummary.earlyMinutes, 0);
  assert.equal(daySummary.expectedClockOut, '17:40');

  const monthSummary = calculateMonthlySummary([today], '2026-12', DEFAULT_SETTINGS);
  assert.equal(monthSummary.totalLateMinutes, 40);
  assert.equal(monthSummary.incompleteLateMinutes, 40);
  assert.equal(monthSummary.toCompensateMinutes, 40);
  assert.equal(getExitTimeToZeroMonth(daySummary, monthSummary, '17:00'), '17:40');

  // If compensated on the same day by leaving at 17:40, calculator zeroes out
  const paidSameDay = makeEntry({
    date: '2026-12-28',
    clockIn: '08:40',
    lunchStart: '12:00',
    lunchEnd: '13:00',
    clockOut: '17:40',
  });
  const paidMonth = calculateMonthlySummary([paidSameDay], '2026-12', DEFAULT_SETTINGS);
  assert.equal(paidMonth.totalLateMinutes, 40);
  assert.equal(paidMonth.incompleteLateMinutes, 0);
  assert.equal(paidMonth.netBalanceMinutes, 0);
  assert.equal(paidMonth.toCompensateMinutes, 0);
});

test('multi-day compensation reduces debt gradually (17:10 + 17:20 + 17:10 zeroes 40 min)', () => {
  const entries: TimeEntry[] = [
    // Day 1: arrived 08:40 and left at 17:00 -> owes 40 min
    makeEntry({ date: '2026-12-01', clockIn: '08:40', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '17:00' }),
    // Day 2: stayed until 17:10 -> pays 10 min (30 left)
    makeEntry({ date: '2026-12-02', clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '17:10' }),
    // Day 3: stayed until 17:20 -> pays 20 min (10 left)
    makeEntry({ date: '2026-12-03', clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '17:20' }),
  ];

  const afterDay3 = calculateMonthlySummary(entries, '2026-12', DEFAULT_SETTINGS);
  assert.equal(afterDay3.netBalanceMinutes, -10);
  assert.equal(afterDay3.toCompensateMinutes, 10);

  // Day 4 arriving at 08:00 suggests 17:10 to zero the month
  const day4Working = makeEntry({ date: '2026-12-04', clockIn: '08:00' });
  const day4Summary = calculateDaySummary(day4Working, DEFAULT_SETTINGS);
  const monthWithDay4 = calculateMonthlySummary([...entries, day4Working], '2026-12', DEFAULT_SETTINGS);
  assert.equal(getExitTimeToZeroMonth(day4Summary, monthWithDay4, '17:00'), '17:10');

  // Finishing Day 4 at 17:10 zeroes the compensation calculator completely
  const day4Done = makeEntry({ date: '2026-12-04', clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '17:10' });
  const afterDay4 = calculateMonthlySummary([...entries, day4Done], '2026-12', DEFAULT_SETTINGS);
  assert.equal(afterDay4.netBalanceMinutes, 0);
  assert.equal(afterDay4.toCompensateMinutes, 0);
});

test('prior overtime credit absorbs part of today late arrival', () => {
  const entries: TimeEntry[] = [
    makeEntry({ date: '2026-12-01', clockIn: '08:00', lunchStart: '12:00', lunchEnd: '13:00', clockOut: '17:30' }), // +30m credit
    makeEntry({ date: '2026-12-02', clockIn: '08:40' }), // 40m late today
  ];
  const month = calculateMonthlySummary(entries, '2026-12', DEFAULT_SETTINGS);
  assert.equal(month.netBalanceMinutes, 30);
  assert.equal(month.incompleteLateMinutes, 40);
  assert.equal(month.toCompensateMinutes, 10);

  const day2Summary = calculateDaySummary(entries[1], DEFAULT_SETTINGS);
  assert.equal(getExitTimeToZeroMonth(day2Summary, month, '17:00'), '17:10');
});

test('calculateCompensationSplits proposes 17:40 (1d), 17:20 (2d), and 17:10 (4d) for 40 min', () => {
  const plans = calculateCompensationSplits(40, '17:00', [1, 2, 4]);
  assert.deepEqual(plans, [
    { days: 1, extraMinutesPerDay: 40, lastDayMinutes: 40, suggestedExit: '17:40' },
    { days: 2, extraMinutesPerDay: 20, lastDayMinutes: 20, suggestedExit: '17:20' },
    { days: 4, extraMinutesPerDay: 10, lastDayMinutes: 10, suggestedExit: '17:10' },
  ]);
});
