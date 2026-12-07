import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    clampCalendarDate, getZonedDateTime, getZonedDateTimeFormatter, isCalendarDate, isClockTime, resolveZonedDateTime, shiftCalendarDate,
} from '../src/utils/date-time.ts';

test('Date and time fields reject invalid dates and allow any minute', () => {
    assert.equal(shiftCalendarDate('2024-01-31', 0, 1), '2024-02-29');
    assert.equal(shiftCalendarDate('2024-02-29', 1), '2024-03-01');
    assert.equal(isCalendarDate('2025-02-29'), false);
    assert.equal(isClockTime('23:57'), true);
    assert.equal(isClockTime('24:00'), false);
    assert.equal(clampCalendarDate(2026, 12, 32), '2026-12-31');
    assert.equal(clampCalendarDate(2026, 13, 31), '2026-12-31');
    assert.equal(clampCalendarDate(2026, 13, 32), '2026-12-31');
    assert.equal(clampCalendarDate(2024, 2, 31), '2024-02-29');
    assert.equal(clampCalendarDate(2026, 2, 31), '2026-02-28');
});

test('Contest wall times use the account zone, including DST transitions', () => {
    const shanghai = getZonedDateTimeFormatter('Asia/Shanghai');
    const midnight = Date.parse('2026-12-07T16:00:00Z');
    assert.deepEqual(getZonedDateTime(midnight, shanghai), { date: '2026-12-08', time: '00:00' });
    assert.deepEqual(resolveZonedDateTime('2026-12-08', '00:00', shanghai), { timestamp: midnight, offset: 480 });

    const newYork = getZonedDateTimeFormatter('America/New_York');
    assert.equal(resolveZonedDateTime('2026-03-08', '02:30', newYork), null);
    const begin = resolveZonedDateTime('2026-03-08', '01:30', newYork);
    assert.deepEqual(getZonedDateTime(begin!.timestamp + 3_600_000, newYork), { date: '2026-03-08', time: '03:30' });
    assert.equal(resolveZonedDateTime('2026-11-01', '01:30', newYork)?.offset, -240);
    const secondOccurrence = Date.parse('2026-11-01T06:30:00Z');
    assert.deepEqual(resolveZonedDateTime('2026-11-01', '01:30', newYork, secondOccurrence), {
        timestamp: secondOccurrence, offset: -300,
    });
});
