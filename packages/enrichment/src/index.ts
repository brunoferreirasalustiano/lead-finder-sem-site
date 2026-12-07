import { isIP } from 'node:net';
import { z } from 'zod';
import type { NormalizedLead } from '@lead-finder/shared';
import {
  sanitizeSourceFailureDiagnostic,
  sourceFailureDiagnosticInputSchema,
  type SourceFailureDiagnostic,
  type SourceFailureDiagnosticInput,
  type SourceFailureReason,
  type SourceFailureStage,
} from '@lead-finder/shared';

export {
  sanitizeSourceFailureDiagnostic,
  sourceFailureDiagnosticSchema,
  sourceFailureProviders,
  sourceFailureReasons,
  sourceFailureStages,
} from '@lead-finder/shared';
export type {
  SourceFailureDiagnostic,
  SourceFailureDiagnosticInput,
  SourceFailureProvider,
  SourceFailureReason,
  SourceFailureStage,
} from '@lead-finder/shared';

export const websiteStatuses = [
  'UNKNOWN',
  'OFFICIAL_SITE_FOUND',
  'NO_OFFICIAL_SITE_CONFIRMED',
] as const;
export type WebsiteStatus = (typeof websiteStatuses)[number];

export const activityStatuses = ['ACTIVE', 'INACTIVE', 'UNCERTAIN'] as const;
export type ActivityStatus = (typeof activityStatuses)[number];

export const evidenceVerificationStatuses = ['VERIFIED', 'OBSERVED', 'UNVERIFIED', 'REJECTED'] as const;
export type EvidenceVerificationStatus = (typeof evidenceVerificationStatuses)[number];

export const isPublicSourceLocator = (value: string): boolean => {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.hostname.length === 0 || url.username !== '' || url.password !== '') return false;
    const hostname = url.hostname.toLowerCase().replace(/\.$/u, '');
    if (['localhost', 'metadata', 'metadata.google.internal'].includes(hostname)
      || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) return false;
    const ipVersion = isIP(hostname);
    if (ipVersion === 4) {
      const octets = hostname.split('.').map(Number);
      const first = octets[0] ?? -1;
      const second = octets[1] ?? -1;
      if (first === 10 || first === 127 || first === 169 && second === 254 || first === 192 && second === 168 || first === 172 && second >= 16 && second <= 31) return false;
    }
    if (ipVersion === 6 && (hostname === '::1' || hostname.startsWith('fe80:') || hostname.startsWith('fc') || hostname.startsWith('fd'))) return false;
    return true;
  } catch {
    return false;
  }
};

const sourceEvidenceSchema = z.object({
  sourceType: z.string().trim().min(1).max(100),
  sourceLocator: z.string().trim().min(1).max(2048).refine(isPublicSourceLocator, 'sourceLocator must be an HTTP(S) public source'),
  observedAt: z.coerce.date(),
  confidence: z.number().min(0).max(1),
});

const identitySchema = sourceEvidenceSchema.extend({
  confirmed: z.boolean(),
});

const activitySchema = sourceEvidenceSchema.extend({
  status: z.enum(activityStatuses),
});

const websiteSchema = sourceEvidenceSchema.extend({
  officialSiteFound: z.boolean(),
});

const emailSchema = sourceEvidenceSchema.extend({
  value: z.string().trim().email().max(320),
  businessAssociation: z.enum(['PASS', 'FAIL', 'UNKNOWN']),
  inferred: z.boolean(),
});

export const businessEnrichmentResultSchema = z.object({
  identity: identitySchema,
  activity: activitySchema,
  website: websiteSchema,
  emails: z.array(emailSchema).max(20),
}).strict();

export type BusinessEnrichmentResult = z.infer<typeof businessEnrichmentResultSchema>;
export const MIN_VERIFIED_EVIDENCE_CONFIDENCE = 0.85;

/**
 * Checks address syntax only. Commercial association is an evidence decision
 * carried separately by `businessAssociation` and must never be inferred from
 * the mailbox provider domain.
 */
export const isBusinessEmailAddress = (value: string): boolean => {
  return z.string().trim().email().max(320).safeParse(value).success;
};

export type BusinessEnrichmentRequest = {
  lead: NormalizedLead;
};

export const providerCallProviders = ['TAVILY', 'CNPJ_WS', 'ENRICHMENT_HTTP'] as const;
export type ProviderCallProvider = (typeof providerCallProviders)[number];
export type ProviderCallOutcome = 'ATTEMPT' | 'SUCCESS' | 'RATE_LIMITED_429' | 'FAILED';
export type ProviderCallTelemetry = {
  provider: ProviderCallProvider;
  outcome: ProviderCallOutcome;
  retryAfterSeconds?: number;
};

export type ProviderCallAccountingEntry = {
  provider: ProviderCallProvider;
  attemptedCalls: number;
  successfulCalls: number;
  rateLimited429Calls: number;
  retryAfterSeconds?: number;
};

const recognizedTimeoutErrorCodes = new Set([
  'ECONNABORTED',
  'ETIMEDOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
]);

const recognizedNetworkErrorCodes = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'EAI_AGAIN',
  'ENETUNREACH',
  'ENOTFOUND',
  'UND_ERR_SOCKET',
]);

const hasRecognizedErrorCode = (error: unknown, codes: ReadonlySet<string>): boolean => {
  const seen = new Set<object>();
  let current: unknown = error;

  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof current !== 'object' || current === null || seen.has(current)) return false;
    seen.add(current);
    const cause = current as { code?: unknown; cause?: unknown };
    if (typeof cause.code === 'string' && codes.has(cause.code.toUpperCase())) return true;
    current = cause.cause;
  }

  return false;
};

export const classifyTransportFailure = (
  error: unknown,
  failureStage: SourceFailureStage,
): SourceFailureDiagnosticInput => {
  const timedOut =
    (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name))
    || hasRecognizedErrorCode(error, recognizedTimeoutErrorCodes);
  const networkFailure = !timedOut && hasRecognizedErrorCode(error, recognizedNetworkErrorCodes);

  return {
    failureStage,
    failureReason: timedOut ? 'TIMEOUT' : networkFailure ? 'NETWORK_ERROR' : 'UNKNOWN',
    retryable: timedOut || networkFailure,
  };
};

const isJsonSyntaxError = (error: unknown): boolean => error instanceof SyntaxError;

export class ProviderCallAccounting {
  private readonly entries = new Map<ProviderCallProvider, ProviderCallAccountingEntry>(
    providerCallProviders.map((provider) => [provider, {
      provider,
      attemptedCalls: 0,
      successfulCalls: 0,
      rateLimited429Calls: 0,
    }]),
  );

  record(event: ProviderCallTelemetry): void {
    const entry = this.entries.get(event.provider);
    if (!entry) return;
    if (event.outcome === 'ATTEMPT') entry.attemptedCalls += 1;
    if (event.outcome === 'SUCCESS') entry.successfulCalls += 1;
    if (event.outcome === 'RATE_LIMITED_429') {
      entry.rateLimited429Calls += 1;
      if (event.retryAfterSeconds !== undefined) entry.retryAfterSeconds = event.retryAfterSeconds;
    }
  }

  snapshot(): ProviderCallAccountingEntry[] {
    return providerCallProviders.map((provider) => {
      const entry = this.entries.get(provider)!;
      return entry.retryAfterSeconds === undefined ? { ...entry } : { ...entry, retryAfterSeconds: entry.retryAfterSeconds };
    });
  }
}

export class EnrichmentError extends Error {
  readonly retryAfterSeconds?: number;
  readonly provider?: ProviderCallProvider;
  readonly reason?: SourceFailureReason;
  readonly httpStatus?: number;
  readonly failureStage: SourceFailureStage;
  readonly retryable: boolean;
  readonly diagnostic: SourceFailureDiagnostic;

  constructor(
    message: string,
    public readonly code:
      | 'ENRICHMENT_EGRESS_DISABLED'
      | 'ENRICHMENT_PROVIDER_DISABLED'
      | 'SOURCE_TEMPORARILY_UNAVAILABLE'
      | 'TAVILY_RATE_LIMITED'
      | 'CNPJ_WS_RATE_LIMITED'
      | 'SOURCE_RATE_LIMITED'
      | 'REGISTRY_NOT_FOUND'
      | 'REGISTRY_CANDIDATE_REJECTED'
      | 'INVALID_SOURCE_RESPONSE',
    retryAfterSeconds?: number,
    provider?: ProviderCallProvider,
    diagnostic?: SourceFailureDiagnosticInput,
  ) {
    super(message);
    if (retryAfterSeconds !== undefined && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) {
      this.retryAfterSeconds = retryAfterSeconds;
    }
    if (provider !== undefined) this.provider = provider;
    const parsedDiagnostic = sourceFailureDiagnosticInputSchema.safeParse(diagnostic);
    const fallback = {
      provider: provider ?? 'UNKNOWN' as const,
      failureStage: 'UNKNOWN' as const,
      failureReason: 'UNKNOWN' as const,
      retryable: false,
    };
    this.diagnostic = parsedDiagnostic.success
      ? sanitizeSourceFailureDiagnostic({ provider: provider ?? 'UNKNOWN', ...parsedDiagnostic.data })
      : fallback;
    this.reason = this.diagnostic.failureReason;
    this.failureStage = this.diagnostic.failureStage;
    this.retryable = this.diagnostic.retryable;
    if (this.diagnostic.httpStatus !== undefined) this.httpStatus = this.diagnostic.httpStatus;
  }
}

export const getNonRetryableEnrichmentError = (
  error: unknown,
  failureStage: SourceFailureStage,
  provider: ProviderCallProvider,
  safeMessage: string,
): EnrichmentError | undefined => {
  if (error instanceof EnrichmentError) {
    return !error.retryable || error.code === 'INVALID_SOURCE_RESPONSE' ? error : undefined;
  }

  const diagnostic = classifyTransportFailure(error, failureStage);
  return diagnostic.retryable
    ? undefined
    : new EnrichmentError(safeMessage, 'SOURCE_TEMPORARILY_UNAVAILABLE', undefined, provider, diagnostic);
};

export interface BusinessContactEnrichmentProvider {
  readonly name: string;
  enrich(request: BusinessEnrichmentRequest): Promise<BusinessEnrichmentResult>;
}

export class DisabledBusinessEnrichmentProvider implements BusinessContactEnrichmentProvider {
  readonly name = 'disabled';

  constructor(private readonly code: 'ENRICHMENT_EGRESS_DISABLED' | 'ENRICHMENT_PROVIDER_DISABLED' = 'ENRICHMENT_EGRESS_DISABLED') {}

  enrich(): Promise<BusinessEnrichmentResult> {
    return Promise.reject(new EnrichmentError(
      this.code === 'ENRICHMENT_PROVIDER_DISABLED' ? 'Enrichment provider credential is unavailable' : 'Enrichment egress is disabled',
      this.code,
    ));
  }
}

export interface HttpBusinessEnrichmentProviderOptions {
  endpoint: string;
  timeoutMs: number;
  maxRetries: number;
  minIntervalMs?: number;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  onCall?: (event: ProviderCallTelemetry) => void;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class HttpBusinessEnrichmentProvider implements BusinessContactEnrichmentProvider {
  readonly name = 'http-business-enrichment';
  private readonly fetchFn: typeof fetch;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private lastRequestAt = 0;

  constructor(private readonly options: HttpBusinessEnrichmentProviderOptions) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.sleepFn = options.sleepFn ?? defaultSleep;
  }

  async enrich(request: BusinessEnrichmentRequest): Promise<BusinessEnrichmentResult> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.options.maxRetries; attempt += 1) {
      const elapsed = Date.now() - this.lastRequestAt;
      const minIntervalMs = this.options.minIntervalMs ?? 0;
      if (elapsed < minIntervalMs) await this.sleepFn(minIntervalMs - elapsed);
      this.lastRequestAt = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
      this.options.onCall?.({ provider: 'ENRICHMENT_HTTP', outcome: 'ATTEMPT' });
      let resultRecorded = false;
      const recordResult = (event: ProviderCallTelemetry): void => {
        resultRecorded = true;
        this.options.onCall?.(event);
      };
      try {
        const response = await this.fetchFn(this.options.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': 'lead-finder-sem-site/0.1' },
          body: JSON.stringify({
            osmType: request.lead.osmType,
            osmId: request.lead.osmId,
            name: request.lead.name,
            category: request.lead.category,
            city: request.lead.city,
            state: request.lead.state,
            address: request.lead.address,
            phone: request.lead.phone,
            website: request.lead.website,
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          if (response.status === 429) {
            const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get('retry-after'));
            recordResult({ provider: 'ENRICHMENT_HTTP', outcome: 'RATE_LIMITED_429', ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) });
            throw new EnrichmentError('Enrichment provider rate limit reached', 'SOURCE_RATE_LIMITED', retryAfterSeconds, 'ENRICHMENT_HTTP', { failureStage: 'ENRICHMENT_REQUEST', failureReason: 'RATE_LIMITED', httpStatus: 429, retryable: true });
          }
          if (response.status < 500 || response.status > 599) {
            recordResult({ provider: 'ENRICHMENT_HTTP', outcome: 'FAILED' });
            throw new EnrichmentError(`Enrichment provider responded with ${response.status}`, 'INVALID_SOURCE_RESPONSE', undefined, 'ENRICHMENT_HTTP', { failureStage: 'ENRICHMENT_REQUEST', failureReason: 'HTTP_STATUS_UNEXPECTED', httpStatus: response.status, retryable: false });
          }
          recordResult({ provider: 'ENRICHMENT_HTTP', outcome: 'FAILED' });
          lastError = new EnrichmentError(`Enrichment provider responded with ${response.status}`, 'SOURCE_TEMPORARILY_UNAVAILABLE', undefined, 'ENRICHMENT_HTTP', { failureStage: 'ENRICHMENT_REQUEST', failureReason: 'HTTP_STATUS_UNEXPECTED', httpStatus: response.status, retryable: true });
        } else {
          let payload: unknown;
          try {
            payload = await response.json();
          } catch (error) {
            recordResult({ provider: 'ENRICHMENT_HTTP', outcome: 'FAILED' });
            if (isJsonSyntaxError(error)) {
              throw new EnrichmentError('Enrichment provider response is not valid JSON', 'INVALID_SOURCE_RESPONSE', undefined, 'ENRICHMENT_HTTP', { failureStage: 'ENRICHMENT_RESPONSE', failureReason: 'INVALID_JSON', httpStatus: response.status, retryable: false });
            }
            throw new EnrichmentError('Enrichment provider response body could not be read', 'SOURCE_TEMPORARILY_UNAVAILABLE', undefined, 'ENRICHMENT_HTTP', {
              ...classifyTransportFailure(error, 'ENRICHMENT_RESPONSE'),
              httpStatus: response.status,
            });
          }
          const parsed = businessEnrichmentResultSchema.safeParse(payload);
          if (!parsed.success) {
            recordResult({ provider: 'ENRICHMENT_HTTP', outcome: 'FAILED' });
            throw new EnrichmentError('Enrichment provider response is invalid', 'INVALID_SOURCE_RESPONSE', undefined, 'ENRICHMENT_HTTP', { failureStage: 'ENRICHMENT_RESPONSE', failureReason: 'SCHEMA_MISMATCH', httpStatus: response.status, retryable: false });
          }
          recordResult({ provider: 'ENRICHMENT_HTTP', outcome: 'SUCCESS' });
          return parsed.data;
        }
      } catch (error) {
        if (!resultRecorded) recordResult({ provider: 'ENRICHMENT_HTTP', outcome: 'FAILED' });
        lastError = error;
        const terminalError = getNonRetryableEnrichmentError(
          error,
          'ENRICHMENT_REQUEST',
          'ENRICHMENT_HTTP',
          'Enrichment provider failure could not be safely retried',
        );
        if (terminalError) throw terminalError;
      } finally {
        clearTimeout(timer);
      }
      if (attempt < this.options.maxRetries) await this.sleepFn(Math.min(500 * 2 ** attempt, 4_000));
    }
    throw lastError instanceof EnrichmentError
      ? lastError
      : new EnrichmentError('Enrichment provider is temporarily unavailable', 'SOURCE_TEMPORARILY_UNAVAILABLE', undefined, 'ENRICHMENT_HTTP', classifyTransportFailure(lastError, 'ENRICHMENT_REQUEST'));
  }
}

export const parseRetryAfterSeconds = (value: string | null): number | undefined => {
  if (!value || !/^\d+(?:\.\d+)?$/u.test(value.trim())) return undefined;
  const seconds = Number(value.trim());
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
};

export function classifyWebsite(result: Pick<BusinessEnrichmentResult, 'website'>): WebsiteStatus {
  if (result.website.officialSiteFound) return 'OFFICIAL_SITE_FOUND';
  return result.website.confidence >= 0.85 ? 'NO_OFFICIAL_SITE_CONFIRMED' : 'UNKNOWN';
}

export function hasVerifiedBusinessEmail(result: Pick<BusinessEnrichmentResult, 'emails'>): boolean {
  return result.emails.some((email) => email.businessAssociation === 'PASS'
    && !email.inferred
    && isBusinessEmailAddress(email.value)
    && email.confidence >= MIN_VERIFIED_EVIDENCE_CONFIDENCE
    && isPublicSourceLocator(email.sourceLocator));
}

export function isReadyForHumanReview(result: BusinessEnrichmentResult): boolean {
  return result.identity.confirmed
    && result.identity.confidence >= MIN_VERIFIED_EVIDENCE_CONFIDENCE
    && result.activity.status === 'ACTIVE'
    && result.activity.confidence >= MIN_VERIFIED_EVIDENCE_CONFIDENCE
    && result.website.officialSiteFound === false
    && classifyWebsite(result) === 'NO_OFFICIAL_SITE_CONFIRMED'
    && result.website.confidence >= MIN_VERIFIED_EVIDENCE_CONFIDENCE
    && hasVerifiedBusinessEmail(result);
}

export * from './providers.js';
