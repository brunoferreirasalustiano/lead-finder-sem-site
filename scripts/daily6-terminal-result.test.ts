import { describe, expect, it } from 'vitest';
import {
  validateDaily6TerminalResult,
  validateDaily6TerminalResultText,
} from './daily6-terminal-result.js';

const batchId = '2026-12-06|09|campinas-sp|daily6-v1';

const completedResult = (overrides: Record<string, unknown> = {}) => ({
  batchId,
  discoveryExecuted: true,
  discoveryTerminalStatus: 'COMPLETED',
  batchStatus: 'COMPLETED',
  batchTerminalReason: 'NO_ELIGIBLE_CANDIDATES',
  stopReason: 'NO_ELIGIBLE_CANDIDATES',
  sent: 0,
  delivered: 0,
  failed: 0,
  ambiguous: 0,
  providerCalls: 0,
  replayed: false,
  ...overrides,
});

describe('Daily-6 terminal result contract', () => {
  it('accepts a completed no-candidate result with zero sends', () => {
    expect(validateDaily6TerminalResult(completedResult(), batchId)).toEqual({
      ok: true,
      reason: 'PASS',
    });
  });

  it('accepts a completed result with at most two confirmed deliveries', () => {
    expect(
      validateDaily6TerminalResult(
        completedResult({
          sent: 2,
          delivered: 2,
          providerCalls: 2,
        }),
        batchId,
      ).ok,
    ).toBe(true);
  });

  it('accepts Gmail SENT reconciliation without counting a new provider call', () => {
    expect(
      validateDaily6TerminalResult(
        completedResult({
          sent: 1,
          delivered: 1,
          providerCalls: 0,
          stopReason: 'TARGET_APPROVED_REACHED',
          batchTerminalReason: 'TARGET_APPROVED_REACHED',
        }),
        batchId,
      ).ok,
    ).toBe(true);
  });

  it('rejects a BLOCKED result even when it reports no counters', () => {
    expect(
      validateDaily6TerminalResult(completedResult({ batchStatus: 'BLOCKED' }), batchId),
    ).toEqual({
      ok: false,
      reason: 'BATCH_NOT_COMPLETED',
    });
  });

  it('rejects failures, ambiguous sends, and replayed results', () => {
    expect(validateDaily6TerminalResult(completedResult({ failed: 1 }), batchId).reason).toBe(
      'SEND_FAILURE_PRESENT',
    );
    expect(validateDaily6TerminalResult(completedResult({ ambiguous: 1 }), batchId).reason).toBe(
      'SEND_AMBIGUOUS',
    );
    expect(validateDaily6TerminalResult(completedResult({ replayed: true }), batchId).reason).toBe(
      'REPLAYED_RESULT',
    );
  });

  it('rejects failure terminal reasons and inconsistent provider counters', () => {
    expect(
      validateDaily6TerminalResult(
        completedResult({ stopReason: 'FAIL_CLOSED', batchTerminalReason: 'FAIL_CLOSED' }),
        batchId,
      ).reason,
    ).toBe('INVALID_TERMINAL_REASON');
    expect(
      validateDaily6TerminalResult(
        completedResult({
          sent: 2,
          delivered: 2,
          providerCalls: 3,
          stopReason: 'TARGET_APPROVED_REACHED',
          batchTerminalReason: 'TARGET_APPROVED_REACHED',
        }),
        batchId,
      ).reason,
    ).toBe('PROVIDER_CALL_LIMIT_EXCEEDED');
    expect(
      validateDaily6TerminalResult(
        completedResult({
          sent: 1,
          delivered: 1,
          providerCalls: 2,
          stopReason: 'TARGET_APPROVED_REACHED',
          batchTerminalReason: 'TARGET_APPROVED_REACHED',
        }),
        batchId,
      ).reason,
    ).toBe('PROVIDER_CALL_COUNT_INCONSISTENT');
    expect(
      validateDaily6TerminalResult(
        completedResult({ batchTerminalReason: 'UNRECOGNIZED' }),
        batchId,
      ).reason,
    ).toBe('INVALID_TERMINAL_REASON');
    expect(
      validateDaily6TerminalResult(
        completedResult({
          stopReason: 'MAX_FINALISTS_REACHED',
          batchTerminalReason: 'NO_ELIGIBLE_CANDIDATES',
        }),
        batchId,
      ).reason,
    ).toBe('TERMINAL_REASON_MISMATCH');
    expect(
      validateDaily6TerminalResult(completedResult({ batchTerminalReason: undefined }), batchId)
        .reason,
    ).toBe('INVALID_TERMINAL_REASON');
    expect(
      validateDaily6TerminalResult(completedResult({ providerCalls: undefined }), batchId).reason,
    ).toBe('INVALID_COUNTER');
    expect(
      validateDaily6TerminalResult(completedResult({ replayed: undefined }), batchId).reason,
    ).toBe('REPLAYED_RESULT');
  });

  it('rejects wrong identity, incomplete discovery, malformed counters, excess sends, and inconsistent delivery', () => {
    expect(validateDaily6TerminalResult(completedResult(), 'other-batch').reason).toBe(
      'BATCH_ID_MISMATCH',
    );
    expect(
      validateDaily6TerminalResult(completedResult({ discoveryExecuted: false }), batchId).reason,
    ).toBe('DISCOVERY_NOT_COMPLETED');
    expect(validateDaily6TerminalResult(completedResult({ sent: 1.5 }), batchId).reason).toBe(
      'INVALID_COUNTER',
    );
    expect(
      validateDaily6TerminalResult(completedResult({ sent: 3, delivered: 3 }), batchId).reason,
    ).toBe('SEND_LIMIT_EXCEEDED');
    expect(
      validateDaily6TerminalResult(completedResult({ sent: 1, delivered: 0 }), batchId).reason,
    ).toBe('DELIVERY_COUNT_MISMATCH');
  });

  it('returns a fixed error class for invalid JSON without echoing the body', () => {
    const result = validateDaily6TerminalResultText('{"secret":"do-not-log"', batchId);
    expect(result).toEqual({ ok: false, reason: 'INVALID_JSON' });
    expect(JSON.stringify(result)).not.toContain('do-not-log');
  });
});
