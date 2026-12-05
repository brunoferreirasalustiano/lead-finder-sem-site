import {
  claimCollection,
  claimLegacyWebsiteRecheck,
  finishCollection,
  fillMissingLeadCollectionLocation,
  getLeadByOsmIdentity,
  listLeadEnrichmentStates,
  type LeadEnrichmentState,
  recordLeadEnrichment,
  insertLeads,
  renewCollectionLease,
  type Database,
} from '@lead-finder/database';
import { calculateLeadScore } from '@lead-finder/lead-scoring';
import { OverpassError, type OverpassClient } from '@lead-finder/overpass-client';
import { EnrichmentError, type BusinessContactEnrichmentProvider } from '@lead-finder/enrichment';
import {
  collectionFailureCodeSchema,
  sanitizeSourceFailureDiagnostic,
  unknownSourceFailureDiagnostic,
  collectSchema,
  type CollectionFailureCode,
  type NormalizedLead,
  type SourceFailureDiagnostic,
} from '@lead-finder/shared';

export type CollectionFailureTelemetry = {
  code: CollectionFailureCode;
  diagnostic: SourceFailureDiagnostic;
  retryAfterSeconds?: number;
};

const identityKey = (value: { osmType: string; osmId: string }) => `${value.osmType}:${value.osmId}`;
const present = (value: string | null | undefined) => Boolean(value?.trim());
const sourceDiagnostic = (error: unknown): SourceFailureDiagnostic => {
  if (error instanceof EnrichmentError || error instanceof OverpassError) {
    return sanitizeSourceFailureDiagnostic(error.diagnostic);
  }
  return unknownSourceFailureDiagnostic;
};

const collectionFailureCode = (error: unknown): CollectionFailureCode => {
  const candidate = error instanceof Error && error.message === 'COLLECTION_LEASE_LOST'
    ? 'COLLECTION_LEASE_LOST'
    : error && typeof error === 'object' && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  const parsed = collectionFailureCodeSchema.safeParse(candidate);
  return parsed.success ? parsed.data : 'COLLECTION_FAILED';
};

export function applyCollectionAreaDefaults(
  area: { city: string; state: string },
  leads: readonly NormalizedLead[],
): NormalizedLead[] {
  return leads.map((lead) => ({
    ...lead,
    city: present(lead.city) ? lead.city : area.city,
    state: present(lead.state) ? lead.state : area.state,
  }));
}

export function selectEnrichmentCandidates(
  candidates: readonly NormalizedLead[],
  states: readonly LeadEnrichmentState[],
  limit: number,
): NormalizedLead[] {
  const byIdentity = new Map(states.map((state) => [identityKey(state), state]));
  const uniqueCandidates = new Map(candidates.map((candidate) => [identityKey(candidate), candidate]));
  return [...uniqueCandidates.values()]
    .filter((candidate) => {
      const state = byIdentity.get(identityKey(candidate));
      const legacySearchSiteClassification = state?.websiteStatus === 'OFFICIAL_SITE_FOUND'
        && state.latestWebsiteEvidenceSource === 'TAVILY_SEARCH';
      return state !== undefined
        && !candidate.isClosed
        && candidate.websiteStatus !== 'OFFICIAL_SITE_FOUND'
        && !state.isBlocked
        && !state.doNotContact
        && !state.isClosed
        && state.crmStage !== 'NAO_CONTATAR'
        && (state.websiteStatus !== 'OFFICIAL_SITE_FOUND' || legacySearchSiteClassification);
    })
    .sort((left, right) => {
      const leftAt = byIdentity.get(identityKey(left))?.lastEnrichedAt?.valueOf() ?? Number.NEGATIVE_INFINITY;
      const rightAt = byIdentity.get(identityKey(right))?.lastEnrichedAt?.valueOf() ?? Number.NEGATIVE_INFINITY;
      return leftAt - rightAt || identityKey(left).localeCompare(identityKey(right));
    })
    .slice(0, Math.max(0, limit));
}

export async function processNextJob(
  db: Database,
  overpass: OverpassClient,
  enrichmentProvider?: BusinessContactEnrichmentProvider,
  maxEnrichmentCandidates = 10,
  maxCandidatesPerJob = 50,
  onFailure?: (telemetry: CollectionFailureTelemetry) => void,
  requestIdentity?: string,
): Promise<boolean> {
  const job = await claimCollection(db, requestIdentity);
  if (!job) return false;
  try {
    const input = collectSchema.parse(job.payload);
    const normalized = applyCollectionAreaDefaults(
      input,
      (await overpass.collect(input)).slice(0, maxCandidatesPerJob),
    );
    await insertLeads(db, normalized.map((lead) => ({ ...lead, score: calculateLeadScore(lead) })));
    await fillMissingLeadCollectionLocation(db, normalized, input);
    if (enrichmentProvider) {
      const states = await listLeadEnrichmentStates(db, normalized);
      const enrichmentCandidates = selectEnrichmentCandidates(normalized, states, maxEnrichmentCandidates);
      const legacyRecheckIdentities = new Set(states
        .filter((state) => state.websiteStatus === 'OFFICIAL_SITE_FOUND'
          && state.latestWebsiteEvidenceSource === 'TAVILY_SEARCH')
        .map(identityKey));
      for (const lead of enrichmentCandidates) {
        if (!(await renewCollectionLease(db, job.id, job.leaseToken))) throw new Error('COLLECTION_LEASE_LOST');
        const persisted = await getLeadByOsmIdentity(db, lead.osmType, lead.osmId);
        if (!persisted) continue;
        if (legacyRecheckIdentities.has(identityKey(lead))
          && !(await claimLegacyWebsiteRecheck(db, persisted.id))) continue;
        const result = await enrichmentProvider.enrich({ lead });
        await recordLeadEnrichment(db, persisted.id, result);
      }
      if (!(await renewCollectionLease(db, job.id, job.leaseToken))) throw new Error('COLLECTION_LEASE_LOST');
    }
    await finishCollection(db, job.id, undefined, job.leaseToken);
  } catch (error) {
    const code = collectionFailureCode(error);
    const diagnostic = sourceDiagnostic(error);
    const retryAfterSeconds = error instanceof EnrichmentError ? error.retryAfterSeconds : undefined;
    onFailure?.({
      code,
      diagnostic,
      ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
    });
    if (code === 'COLLECTION_LEASE_LOST') throw error;
    await finishCollection(db, job.id, code, job.leaseToken, diagnostic);
  }
  return true;
}
