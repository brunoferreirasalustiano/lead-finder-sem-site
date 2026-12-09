import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

type FailureReason =
  | 'INVALID_ARGUMENTS'
  | 'RESPONSE_READ_FAILED'
  | 'INVALID_JSON'
  | 'RESULT_NOT_OBJECT'
  | 'BATCH_ID_MISMATCH'
  | 'DISCOVERY_NOT_COMPLETED'
  | 'DISCOVERY_LIMIT_EXCEEDED'
  | 'FINALIST_LIMIT_EXCEEDED'
  | 'INVALID_COUNTER'
  | 'COUNTER_RELATIONSHIP_INVALID'
  | 'APPROVED_LIMIT_EXCEEDED'
  | 'TARGET_REACHED_MISMATCH'
  | 'TERMINAL_REASON_COUNTER_MISMATCH'
  | 'SEND_LIMIT_EXCEEDED'
  | 'PROVIDER_CALL_LIMIT_EXCEEDED'
  | 'PROVIDER_CALL_COUNT_INCONSISTENT'
  | 'INVALID_TERMINAL_REASON'
  | 'TERMINAL_REASON_MISMATCH'
  | 'DELIVERY_COUNT_MISMATCH'
  | 'SEND_FAILURE_PRESENT'
  | 'SEND_AMBIGUOUS'
  | 'REPLAYED_RESULT'
  | 'BATCH_NOT_COMPLETED';

type Validation = { ok: true; reason: 'PASS' } | { ok: false; reason: FailureReason };

const DAILY6_RESULT_LIMITS = Object.freeze({
  maxDiscovered: 40,
  maxFinalistsEvaluated: 15,
  maxApproved: 2,
  maxSends: 2,
  maxProviderCalls: 2,
});

const failure = (reason: FailureReason): Validation => ({ ok: false, reason });

const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;

export function validateDaily6TerminalResult(input: unknown, expectedBatchId: string): Validation {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return failure('RESULT_NOT_OBJECT');
  }

  const result = input as Record<string, unknown>;
  if (result.batchId !== expectedBatchId) return failure('BATCH_ID_MISMATCH');
  if (result.discoveryExecuted !== true || result.discoveryTerminalStatus !== 'COMPLETED') {
    return failure('DISCOVERY_NOT_COMPLETED');
  }

  const discovered = count(result.discovered);
  const cheapFilterRejected = count(result.cheapFilterRejected);
  const ranked = count(result.ranked);
  const finalistsEvaluated = count(result.finalistsEvaluated);
  const enriched = count(result.enriched);
  const autoApproved = count(result.autoApproved);
  const ready = count(result.ready);
  const sent = count(result.sent);
  const delivered = count(result.delivered);
  const failed = count(result.failed);
  const ambiguous = count(result.ambiguous);
  const providerCalls = count(result.providerCalls);
  if (
    discovered === null ||
    cheapFilterRejected === null ||
    ranked === null ||
    finalistsEvaluated === null ||
    enriched === null ||
    autoApproved === null ||
    ready === null ||
    sent === null ||
    delivered === null ||
    failed === null ||
    ambiguous === null ||
    providerCalls === null
  ) {
    return failure('INVALID_COUNTER');
  }
  if (discovered > DAILY6_RESULT_LIMITS.maxDiscovered) return failure('DISCOVERY_LIMIT_EXCEEDED');
  if (finalistsEvaluated > DAILY6_RESULT_LIMITS.maxFinalistsEvaluated) {
    return failure('FINALIST_LIMIT_EXCEEDED');
  }
  if (sent > DAILY6_RESULT_LIMITS.maxSends) return failure('SEND_LIMIT_EXCEEDED');
  if (providerCalls > DAILY6_RESULT_LIMITS.maxProviderCalls) {
    return failure('PROVIDER_CALL_LIMIT_EXCEEDED');
  }
  if (autoApproved > DAILY6_RESULT_LIMITS.maxApproved) return failure('APPROVED_LIMIT_EXCEEDED');
  if (
    cheapFilterRejected > discovered ||
    ranked > discovered ||
    ranked + cheapFilterRejected !== discovered ||
    finalistsEvaluated > ranked ||
    enriched !== finalistsEvaluated ||
    finalistsEvaluated > discovered ||
    autoApproved > finalistsEvaluated ||
    ready > autoApproved ||
    sent > ready ||
    sent > autoApproved
  ) {
    return failure('COUNTER_RELATIONSHIP_INVALID');
  }
  if (typeof result.targetReached !== 'boolean' || result.targetReached !== (autoApproved === 2)) {
    return failure('TARGET_REACHED_MISMATCH');
  }
  if (delivered !== sent) return failure('DELIVERY_COUNT_MISMATCH');
  // Gmail SENT reconciliation can confirm a prior provider delivery without
  // making a new provider call, so providerCalls may be lower than sent.
  if (providerCalls > sent) return failure('PROVIDER_CALL_COUNT_INCONSISTENT');
  if (failed !== 0) return failure('SEND_FAILURE_PRESENT');
  if (ambiguous !== 0) return failure('SEND_AMBIGUOUS');
  if (result.replayed !== false) return failure('REPLAYED_RESULT');
  if (result.batchStatus !== 'COMPLETED') return failure('BATCH_NOT_COMPLETED');

  const successfulTerminalReasons = new Set([
    'NO_ELIGIBLE_CANDIDATES',
    'MAX_FINALISTS_REACHED',
    'TARGET_APPROVED_REACHED',
  ]);
  if (
    typeof result.stopReason !== 'string' ||
    !successfulTerminalReasons.has(result.stopReason) ||
    typeof result.batchTerminalReason !== 'string' ||
    !successfulTerminalReasons.has(result.batchTerminalReason)
  ) {
    return failure('INVALID_TERMINAL_REASON');
  }
  if (
    (result.stopReason === 'TARGET_APPROVED_REACHED') !==
    (autoApproved === DAILY6_RESULT_LIMITS.maxApproved)
  ) {
    return failure('TERMINAL_REASON_COUNTER_MISMATCH');
  }
  if (
    result.stopReason === 'MAX_FINALISTS_REACHED' &&
    finalistsEvaluated !== DAILY6_RESULT_LIMITS.maxFinalistsEvaluated
  ) {
    return failure('TERMINAL_REASON_COUNTER_MISMATCH');
  }
  if (
    result.stopReason === 'NO_ELIGIBLE_CANDIDATES' &&
    (finalistsEvaluated !== ranked ||
      finalistsEvaluated >= DAILY6_RESULT_LIMITS.maxFinalistsEvaluated)
  ) {
    return failure('TERMINAL_REASON_COUNTER_MISMATCH');
  }
  if (result.batchTerminalReason !== result.stopReason) {
    return failure('TERMINAL_REASON_MISMATCH');
  }

  return { ok: true, reason: 'PASS' };
}

export function validateDaily6TerminalResultText(
  text: string,
  expectedBatchId: string,
): Validation {
  let result: unknown;
  try {
    result = JSON.parse(text) as unknown;
  } catch {
    return failure('INVALID_JSON');
  }

  return validateDaily6TerminalResult(result, expectedBatchId);
}

async function runCli(): Promise<void> {
  const [responsePath, expectedBatchId] = process.argv.slice(2);
  if (!responsePath || !expectedBatchId) {
    process.stderr.write('DAILY6_TERMINAL_RESULT_FAILURE_CLASS=INVALID_ARGUMENTS\n');
    process.exitCode = 2;
    return;
  }

  let responseText: string;
  try {
    responseText = await readFile(responsePath, 'utf8');
  } catch {
    process.stderr.write('DAILY6_TERMINAL_RESULT_FAILURE_CLASS=RESPONSE_READ_FAILED\n');
    process.exitCode = 1;
    return;
  }

  const validation = validateDaily6TerminalResultText(responseText, expectedBatchId);
  if (!validation.ok) {
    process.stderr.write(`DAILY6_TERMINAL_RESULT_FAILURE_CLASS=${validation.reason}\n`);
    process.exitCode = 1;
    return;
  }

  process.stdout.write('DAILY6_TERMINAL_RESULT_VALIDATION=PASS\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runCli();
}
