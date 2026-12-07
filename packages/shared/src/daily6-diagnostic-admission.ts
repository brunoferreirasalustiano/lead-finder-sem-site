import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DAILY6_DIAGNOSTIC_WINDOW_POLICY = {
  timeZone: 'America/Sao_Paulo',
  diagnosticJobTimeoutMinutes: 30,
  safetyBufferMinutes: 5,
  dispatcherJobTimeoutMinutes: 45,
  naturalRunWindows: [
    { slotStart: '09:07', latestStart: '13:00' },
    { slotStart: '13:07', latestStart: '15:00' },
    { slotStart: '16:07', latestStart: '20:00' },
  ],
} as const;

type LocalDateTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

type DiagnosticAdmission = { allowed: true } | { allowed: false; reason: 'DAILY6_SLOT_WINDOW' };

const minuteMilliseconds = 60_000;
const localTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DAILY6_DIAGNOSTIC_WINDOW_POLICY.timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const localDateTime = (epochMilliseconds: number): LocalDateTime => {
  const values = new Map<string, string>();
  for (const { type, value } of localTimeFormatter.formatToParts(new Date(epochMilliseconds))) {
    values.set(type, value);
  }
  const numberPart = (name: string): number => {
    const value = values.get(name);
    if (value === undefined) throw new Error('Unable to resolve diagnostic time zone');
    return Number(value);
  };
  return {
    year: numberPart('year'),
    month: numberPart('month'),
    day: numberPart('day'),
    hour: numberPart('hour'),
    minute: numberPart('minute'),
    second: numberPart('second'),
  };
};

const addCalendarDays = (value: LocalDateTime, days: number): LocalDateTime => {
  const next = new Date(Date.UTC(value.year, value.month - 1, value.day + days));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
    hour: 0,
    minute: 0,
    second: 0,
  };
};

const zonedLocalTimeToEpoch = (date: LocalDateTime, hour: number, minute: number): number => {
  const targetAsUtc = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  let candidate = targetAsUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const observed = localDateTime(candidate);
    const observedAsUtc = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
    );
    const correction = targetAsUtc - observedAsUtc;
    if (correction === 0) return candidate;
    candidate += correction;
  }
  throw new Error('Unable to resolve Daily-6 local slot time');
};

const parseTime = (value: string): { hour: number; minute: number } => {
  const match = /^(\d{2}):(\d{2})$/u.exec(value);
  if (!match) throw new Error('Invalid Daily-6 slot contract');
  return { hour: Number(match[1]), minute: Number(match[2]) };
};

export const evaluateDaily6DiagnosticAdmission = (now: Date): DiagnosticAdmission => {
  const nowEpoch = now.getTime();
  if (!Number.isFinite(nowEpoch)) throw new RangeError('Invalid diagnostic admission time');

  const diagnosticBudget =
    (DAILY6_DIAGNOSTIC_WINDOW_POLICY.diagnosticJobTimeoutMinutes +
      DAILY6_DIAGNOSTIC_WINDOW_POLICY.safetyBufferMinutes) *
    minuteMilliseconds;
  const candidateEnd = nowEpoch + diagnosticBudget;
  const currentLocalDate = localDateTime(nowEpoch);
  const dispatcherRuntime =
    DAILY6_DIAGNOSTIC_WINDOW_POLICY.dispatcherJobTimeoutMinutes * minuteMilliseconds;

  for (const dayOffset of [-1, 0, 1]) {
    const date = addCalendarDays(currentLocalDate, dayOffset);
    for (const window of DAILY6_DIAGNOSTIC_WINDOW_POLICY.naturalRunWindows) {
      const start = parseTime(window.slotStart);
      const latestStart = parseTime(window.latestStart);
      const protectedStart = zonedLocalTimeToEpoch(date, start.hour, start.minute);
      const latestDispatcherStart = zonedLocalTimeToEpoch(
        date,
        latestStart.hour,
        latestStart.minute,
      );
      const protectedEnd = latestDispatcherStart + dispatcherRuntime;
      if (nowEpoch < protectedEnd && candidateEnd > protectedStart) {
        return { allowed: false, reason: 'DAILY6_SLOT_WINDOW' };
      }
    }
  }

  return { allowed: true };
};

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';
if (invokedPath === import.meta.url) {
  const admission = evaluateDaily6DiagnosticAdmission(new Date());
  if (admission.allowed) {
    process.stdout.write('DIAGNOSTIC_ADMISSION=PASS\n');
  } else {
    process.stderr.write('DIAGNOSTIC_ADMISSION=REJECTED\n');
    process.stderr.write('DIAGNOSTIC_ADMISSION_REASON=DAILY6_SLOT_WINDOW\n');
    process.exitCode = 1;
  }
}
