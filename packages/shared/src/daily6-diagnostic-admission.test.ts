import { describe, expect, it } from 'vitest';
import {
  DAILY6_DIAGNOSTIC_WINDOW_POLICY,
  evaluateDaily6DiagnosticAdmission,
} from './daily6-diagnostic-admission.js';

describe('Daily-6 diagnostic admission window', () => {
  it('admits a diagnostic that ends before the first natural slot window', () => {
    expect(evaluateDaily6DiagnosticAdmission(new Date('2026-12-07T11:31:00Z'))).toEqual({
      allowed: true,
    });
  });

  it('admits the exact 35-minute boundary before a slot, but rejects one minute later', () => {
    expect(evaluateDaily6DiagnosticAdmission(new Date('2026-12-07T11:32:00Z'))).toEqual({
      allowed: true,
    });
    expect(evaluateDaily6DiagnosticAdmission(new Date('2026-12-07T11:33:00Z'))).toEqual({
      allowed: false,
      reason: 'DAILY6_SLOT_WINDOW',
    });
  });

  it.each([
    ['09:07 natural slot', '2026-12-07T12:07:00Z'],
    ['accepted delayed morning slot', '2026-12-07T15:30:00Z'],
    ['overlap between afternoon slots', '2026-12-07T18:46:00Z'],
    ['final slot execution window', '2026-12-07T23:30:00Z'],
  ])('rejects diagnostics during %s', (_name, instant) => {
    expect(evaluateDaily6DiagnosticAdmission(new Date(instant))).toEqual({
      allowed: false,
      reason: 'DAILY6_SLOT_WINDOW',
    });
  });

  it('admits at the exact end of the final possible run window', () => {
    expect(evaluateDaily6DiagnosticAdmission(new Date('2026-12-07T23:44:00Z'))).toEqual({
      allowed: false,
      reason: 'DAILY6_SLOT_WINDOW',
    });
    expect(evaluateDaily6DiagnosticAdmission(new Date('2026-12-07T23:45:00Z'))).toEqual({
      allowed: true,
    });
  });

  it('protects the next morning slot across the local-date boundary', () => {
    expect(evaluateDaily6DiagnosticAdmission(new Date('2026-12-08T11:32:00Z'))).toEqual({
      allowed: true,
    });
    expect(evaluateDaily6DiagnosticAdmission(new Date('2026-12-08T11:33:00Z'))).toEqual({
      allowed: false,
      reason: 'DAILY6_SLOT_WINDOW',
    });
  });

  it('keeps the slot deadlines and runtime limits explicit for contract tests', () => {
    expect(DAILY6_DIAGNOSTIC_WINDOW_POLICY).toEqual({
      timeZone: 'America/Sao_Paulo',
      diagnosticJobTimeoutMinutes: 30,
      safetyBufferMinutes: 5,
      dispatcherJobTimeoutMinutes: 45,
      naturalRunWindows: [
        { slotStart: '09:07', latestStart: '13:00' },
        { slotStart: '13:07', latestStart: '15:00' },
        { slotStart: '16:07', latestStart: '20:00' },
      ],
    });
  });
});
