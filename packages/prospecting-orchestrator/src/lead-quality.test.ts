import { describe, expect, it } from 'vitest';
import {
  calculateLeadQualityScore,
  evaluateLeadQualification,
  type LeadQualificationEvidence,
  type LeadBlockingReason,
} from './lead-quality.js';

const completeEvidence: LeadQualificationEvidence = {
  apparentActivity: true,
  noOfficialDomain: true,
  publicBusinessEmail: true,
  noPreviousContact: true,
  noSuppressionOrBounce: true,
};

const evaluateActiveLead = (
  input: Omit<Parameters<typeof evaluateLeadQualification>[0], 'businessActivityStatus'>,
) => evaluateLeadQualification({ ...input, businessActivityStatus: 'ACTIVE_CONFIRMED' });

const withBlockingReason = (reason: LeadBlockingReason) =>
  evaluateActiveLead({ evidence: completeEvidence, blockingReasons: [reason] });

describe('lead quality score', () => {
  it('returns score 100 when every criterion is present', () => {
    const result = evaluateActiveLead({ evidence: completeEvidence, blockingReasons: [] });
    expect(result.score).toEqual({
      total: 100,
      breakdown: { apparentActivity: 20, noOfficialDomain: 25, publicBusinessEmail: 25, noPreviousContact: 15, noSuppressionOrBounce: 15 },
    });
    expect(result.eligible).toBe(true);
  });

  it('accepts the exact threshold when a quality signal is absent and safety gates pass', () => {
    const result = evaluateActiveLead({
      evidence: { ...completeEvidence, apparentActivity: false },
      blockingReasons: [],
    });
    expect(result.score.total).toBe(80);
    expect(result.eligible).toBe(true);
    expect(result.blockingReasons).toEqual([]);
  });

  it.each([
    ['official domain signal', 'noOfficialDomain', 75],
    ['business email signal', 'publicBusinessEmail', 75],
  ] as const)('keeps negative %s as a score signal below the threshold', (_label, key, expectedScore) => {
    const result = evaluateActiveLead({
      evidence: { ...completeEvidence, [key]: false },
      blockingReasons: [],
    });
    expect(result.score.total).toBe(expectedScore);
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toEqual([]);
    expect(result.rejectionReasons).toContain('SCORE_BELOW_THRESHOLD');
  });

  it.each([
    ['prior contact', 'noPreviousContact', 'PREVIOUS_CONTACT_FOUND', 85],
    ['suppression or bounce clearance', 'noSuppressionOrBounce', 'SUPPRESSION_OR_BOUNCE_FOUND', 85],
  ] as const)('keeps negative %s as an absolute safety blocker', (_label, key, reason, expectedScore) => {
    const result = evaluateActiveLead({
      evidence: { ...completeEvidence, [key]: false },
      blockingReasons: [],
    });
    expect(result.score.total).toBe(expectedScore);
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toContain(reason);
    expect(result.rejectionReasons).toContain(reason);
  });

  it.each([
    ['previous contact', 'PREVIOUS_CONTACT_FOUND'],
    ['opt out', 'OPT_OUT_FOUND'],
    ['do not contact', 'DO_NOT_CONTACT'],
    ['NAO_CONTATAR', 'NAO_CONTATAR'],
    ['bounce', 'BOUNCE_FOUND'],
    ['official site', 'OFFICIAL_DOMAIN_FOUND'],
  ] as const)('rejects a score above threshold with %s', (_label, reason) => {
    const result = withBlockingReason(reason);
    expect(result.score.total).toBeGreaterThan(80);
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toContain(reason);
    expect(result.rejectionReasons).toContain(reason);
  });

  it('rejects a score below threshold', () => {
    const result = evaluateActiveLead({ evidence: { ...completeEvidence, publicBusinessEmail: false, noOfficialDomain: false }, blockingReasons: [] });
    expect(result.score.total).toBe(50);
    expect(result.eligible).toBe(false);
    expect(result.rejectionReasons).toContain('SCORE_BELOW_THRESHOLD');
  });

  it('fails closed for ambiguous results and audit failures', () => {
    expect(withBlockingReason('AMBIGUOUS_RESULT').eligible).toBe(false);
    expect(withBlockingReason('AUDIT_FAILURE').eligible).toBe(false);
  });

  it('returns every simultaneous blocking reason without duplicates', () => {
    const reasons: LeadBlockingReason[] = ['OPT_OUT_FOUND', 'DUPLICATE_FOUND', 'BOUNCE_FOUND', 'OPT_OUT_FOUND'];
    const result = evaluateActiveLead({ evidence: completeEvidence, blockingReasons: reasons });
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toEqual(['DUPLICATE_FOUND', 'BOUNCE_FOUND', 'OPT_OUT_FOUND']);
    expect(result.rejectionReasons).toEqual(['DUPLICATE_FOUND', 'BOUNCE_FOUND', 'OPT_OUT_FOUND']);
  });

  it('keeps breakdown bounded and exactly additive', () => {
    const score = calculateLeadQualityScore({
      apparentActivity: false,
      noOfficialDomain: true,
      publicBusinessEmail: false,
      noPreviousContact: true,
      noSuppressionOrBounce: false,
    });
    expect(score.total).toBe(Object.values(score.breakdown).reduce((sum, value) => sum + value, 0));
    expect(Object.values(score.breakdown).every((value) => value >= 0 && value <= 100)).toBe(true);
    expect(score.total).toBeGreaterThanOrEqual(0);
    expect(score.total).toBeLessThanOrEqual(100);
  });

  it('fails closed for invalid evidence or insufficient evidence', () => {
    const invalid = evaluateActiveLead({ evidence: { ...completeEvidence, apparentActivity: 'unknown' as unknown as boolean }, blockingReasons: [] });
    expect(invalid.eligible).toBe(false);
    expect(invalid.blockingReasons).toEqual(['AMBIGUOUS_RESULT']);
    const empty = evaluateActiveLead({
      evidence: { apparentActivity: false, noOfficialDomain: false, publicBusinessEmail: false, noPreviousContact: false, noSuppressionOrBounce: false },
      blockingReasons: [],
    });
    expect(empty.blockingReasons).toEqual(['PREVIOUS_CONTACT_FOUND', 'SUPPRESSION_OR_BOUNCE_FOUND']);
    expect(empty.rejectionReasons).toEqual([
      'PREVIOUS_CONTACT_FOUND',
      'SUPPRESSION_OR_BOUNCE_FOUND',
      'SCORE_BELOW_THRESHOLD',
      'INSUFFICIENT_EVIDENCE',
    ]);
  });

  it('fails closed when blocking reasons have an unexpected runtime shape', () => {
    const result = evaluateActiveLead({ evidence: completeEvidence, blockingReasons: { reason: 'OPT_OUT_FOUND' } as unknown as readonly LeadBlockingReason[] });
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toEqual(['AMBIGUOUS_RESULT']);

    const unknownReason = evaluateActiveLead({
      evidence: completeEvidence,
      blockingReasons: ['FUTURE_REASON'] as unknown as readonly LeadBlockingReason[],
    });
    expect(unknownReason.eligible).toBe(false);
    expect(unknownReason.blockingReasons).toEqual(['AMBIGUOUS_RESULT']);

    const negativeEvidence = evaluateActiveLead({
      evidence: { ...completeEvidence, apparentActivity: false },
      blockingReasons: { reason: 'OPT_OUT_FOUND' } as unknown as readonly LeadBlockingReason[],
    });
    expect(negativeEvidence.eligible).toBe(false);
    expect(negativeEvidence.blockingReasons).toEqual(['AMBIGUOUS_RESULT']);
  });

  it('honors an explicit inactive-or-uncertain business gate at the exact score threshold', () => {
    const result = evaluateLeadQualification({
      evidence: { ...completeEvidence, apparentActivity: false },
      businessActivityStatus: 'ACTIVE_CONFIRMED',
      blockingReasons: ['INACTIVE_OR_UNCERTAIN_ACTIVITY'],
    });
    expect(result.score.total).toBe(80);
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toEqual(['INACTIVE_OR_UNCERTAIN_ACTIVITY']);
  });

  it('fails closed when the required independent safety-gate result is missing at runtime', () => {
    const positiveEvidenceMissingGate = evaluateLeadQualification({
      evidence: completeEvidence,
      businessActivityStatus: 'ACTIVE_CONFIRMED',
    } as unknown as Parameters<typeof evaluateLeadQualification>[0]);
    expect(positiveEvidenceMissingGate.eligible).toBe(false);
    expect(positiveEvidenceMissingGate.blockingReasons).toEqual(['AMBIGUOUS_RESULT']);

    const result = evaluateLeadQualification({
      evidence: { ...completeEvidence, apparentActivity: false },
      businessActivityStatus: 'ACTIVE_CONFIRMED',
    } as unknown as Parameters<typeof evaluateLeadQualification>[0]);
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toEqual(['AMBIGUOUS_RESULT']);
  });

  it.each(['INACTIVE', 'UNKNOWN'] as const)(
    'rejects activity status %s even when score is 100',
    (businessActivityStatus) => {
      const result = evaluateLeadQualification({
        evidence: completeEvidence,
        businessActivityStatus,
        blockingReasons: [],
      });
      expect(result.score.total).toBe(100);
      expect(result.eligible).toBe(false);
      expect(result.blockingReasons).toEqual(['INACTIVE_OR_UNCERTAIN_ACTIVITY']);
    },
  );

  it.each([
    ['missing', undefined],
    ['null', null],
    ['malformed', 'ACTIVE'],
  ] as const)('fails closed for %s business activity status', (_label, businessActivityStatus) => {
    const result = evaluateLeadQualification({
      evidence: completeEvidence,
      businessActivityStatus,
      blockingReasons: [],
    } as unknown as Parameters<typeof evaluateLeadQualification>[0]);
    expect(result.eligible).toBe(false);
    expect(result.blockingReasons).toEqual(['AMBIGUOUS_RESULT']);
  });
});
