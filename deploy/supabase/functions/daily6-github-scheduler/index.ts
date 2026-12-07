import {
  classifyGithubDispatch,
  createGithubAppJwt,
  resolveNaturalSlot,
  secureSecretEquals,
} from './core.ts';

const GITHUB_OWNER = 'brunoferreirasalustiano';
const GITHUB_REPOSITORY = 'lead-finder-sem-site';
const GITHUB_WORKFLOW = 'daily6-dispatcher.yml';
const GITHUB_REF = 'main';
const JSON_HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' };

type DispatchStatus = 'DISPATCH_ACCEPTED' | 'DISPATCH_REJECTED' | 'DISPATCH_AMBIGUOUS';
type LedgerStatus = DispatchStatus | 'WORKFLOW_CLAIMED' | 'WORKFLOW_SUCCEEDED' | 'WORKFLOW_FAILED';

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`${name}_MISSING`);
  return value;
}

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function validatedSupabaseBaseUrl(): URL {
  const baseUrl = new URL(requiredEnv('SUPABASE_URL'));
  if (
    baseUrl.protocol !== 'https:' ||
    baseUrl.hostname !== 'ondvzdvlwntrnieodifi.supabase.co' ||
    baseUrl.port !== '' ||
    baseUrl.username !== '' ||
    baseUrl.password !== '' ||
    baseUrl.pathname !== '/' ||
    baseUrl.search !== '' ||
    baseUrl.hash !== ''
  ) {
    throw new Error('SUPABASE_URL_INVALID');
  }
  return baseUrl;
}

async function githubAppJwt(now: Date): Promise<string> {
  return await createGithubAppJwt(
    requiredEnv('DAILY6_GITHUB_APP_ID'),
    requiredEnv('DAILY6_GITHUB_APP_PRIVATE_KEY_PKCS8'),
    now,
  );
}

async function githubAppDispatchActor(now: Date): Promise<string> {
  const appJwt = await githubAppJwt(now);
  const appResponse = await fetch('https://api.github.com/app', {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${appJwt}`,
      'x-github-api-version': '2022-11-28',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!appResponse.ok) throw new Error(`GITHUB_APP_IDENTITY_${appResponse.status}`);
  const appBody = (await appResponse.json()) as { id?: unknown; slug?: unknown };
  if (
    appBody.id !== Number(requiredEnv('DAILY6_GITHUB_APP_ID')) ||
    typeof appBody.slug !== 'string' ||
    !/^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/u.test(appBody.slug)
  ) {
    throw new Error('GITHUB_APP_IDENTITY_INVALID_RESPONSE');
  }
  return `${appBody.slug}[bot]`;
}

type GithubInstallationAuthentication = Readonly<{
  token: string;
  workflowDispatchPermission: 'PASS';
}>;

async function githubInstallationAuthentication(
  now: Date,
): Promise<GithubInstallationAuthentication> {
  const appJwt = await createGithubAppJwt(
    requiredEnv('DAILY6_GITHUB_APP_ID'),
    requiredEnv('DAILY6_GITHUB_APP_PRIVATE_KEY_PKCS8'),
    now,
  );
  const installationId = requiredEnv('DAILY6_GITHUB_APP_INSTALLATION_ID');
  if (!/^[0-9]+$/u.test(installationId)) throw new Error('GITHUB_INSTALLATION_ID_INVALID');
  const response = await fetch(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: 'POST',
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${appJwt}`,
        'x-github-api-version': '2022-11-28',
      },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) throw new Error(`GITHUB_APP_AUTH_${response.status}`);
  const body = (await response.json()) as {
    token?: unknown;
    permissions?: { actions?: unknown };
  };
  if (
    typeof body.token !== 'string' ||
    body.token.length < 20 ||
    body.permissions?.actions !== 'write'
  ) {
    throw new Error('GITHUB_APP_AUTH_INVALID_RESPONSE');
  }
  return { token: body.token, workflowDispatchPermission: 'PASS' };
}

function githubHeaders(token: string): Record<string, string> {
  return {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    'x-github-api-version': '2022-11-28',
  };
}

async function claimLedger(
  slot: NonNullable<ReturnType<typeof resolveNaturalSlot>>,
  correlationId: string,
  nonce: string,
) {
  const baseUrl = validatedSupabaseBaseUrl();
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetch(new URL('/rest/v1/rpc/reserve_daily6_scheduler_dispatch', baseUrl), {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      authorization: `Bearer ${serviceRoleKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      p_request_identity: slot.requestIdentity,
      p_correlation_id: correlationId,
      p_dispatch_nonce: nonce,
      p_scheduled_at: slot.scheduledAt,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('LEDGER_CLAIM_FAILED');
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('LEDGER_RESERVATION_INVALID_RESPONSE');
  }
  if (!Array.isArray(body) || body.length !== 1) {
    throw new Error('LEDGER_RESERVATION_INVALID_RESPONSE');
  }
  const reservation: unknown = body[0];
  if (
    typeof reservation !== 'object' ||
    reservation === null ||
    !('reservation_status' in reservation)
  ) {
    throw new Error('LEDGER_RESERVATION_INVALID_RESPONSE');
  }
  const status = (reservation as { reservation_status?: unknown }).reservation_status;
  if (status === 'CLAIMED') return;
  if (status === 'IDENTITY_ALREADY_EXISTS') throw new Error('LEDGER_IDENTITY_ALREADY_EXISTS');
  if (status === 'GLOBAL_EXECUTION_FENCE_BUSY') throw new Error('GLOBAL_EXECUTION_FENCE_BUSY');
  throw new Error('LEDGER_RESERVATION_INVALID_RESPONSE');
}

async function reapExpiredUnclaimedDispatches(): Promise<number> {
  const baseUrl = validatedSupabaseBaseUrl();
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetch(new URL('/rest/v1/rpc/reap_daily6_unclaimed_dispatches', baseUrl), {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      authorization: 'Bearer ' + serviceRoleKey,
      'content-type': 'application/json',
    },
    body: '{}',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('LEDGER_REAPER_FAILED');
  const count: unknown = await response.json();
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('LEDGER_REAPER_INVALID_RESPONSE');
  }
  return count;
}

async function updateLedger(
  nonce: string,
  status: DispatchStatus,
  githubHttpStatus: number | null,
  errorClass: string | null,
): Promise<boolean> {
  const baseUrl = validatedSupabaseBaseUrl();
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetch(
    new URL(
      `/rest/v1/daily6_scheduler_dispatches?dispatch_nonce=eq.${encodeURIComponent(nonce)}&status=eq.CLAIMED`,
      baseUrl,
    ),
    {
      method: 'PATCH',
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
        'content-type': 'application/json',
        prefer: 'return=representation',
      },
      body: JSON.stringify({
        status,
        github_http_status: githubHttpStatus,
        error_class: errorClass,
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) return false;
  const rows = (await response.json()) as { status?: unknown }[];
  if (rows.length === 1) return rows[0]?.status === status;
  if (rows.length !== 0) return false;

  // GitHub can start the workflow before this PATCH reaches PostgREST. In that
  // legitimate race the workflow has already advanced the same nonce, so read
  // back the opaque state instead of treating an HTTP 2xx/zero-row response as proof.
  const currentStatus = await readLedgerStatus(nonce);
  return ['WORKFLOW_CLAIMED', 'WORKFLOW_SUCCEEDED', 'WORKFLOW_FAILED'].includes(
    currentStatus ?? '',
  );
}

async function readLedgerStatus(nonce: string): Promise<LedgerStatus | null> {
  const baseUrl = validatedSupabaseBaseUrl();
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetch(
    new URL(
      `/rest/v1/daily6_scheduler_dispatches?dispatch_nonce=eq.${encodeURIComponent(nonce)}&select=status&limit=2`,
      baseUrl,
    ),
    {
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
      },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) return null;
  const rows = (await response.json()) as { status?: unknown }[];
  if (rows.length !== 1 || typeof rows[0]?.status !== 'string') return null;
  return rows[0].status as LedgerStatus;
}

function validatedHmlApiUrl(): URL {
  const hmlApiUrl = new URL(requiredEnv('DAILY6_HML_API_URL'));
  if (
    hmlApiUrl.protocol !== 'https:' ||
    hmlApiUrl.hostname !== 'lead-finder-api-hml.onrender.com' ||
    hmlApiUrl.port !== '' ||
    hmlApiUrl.username !== '' ||
    hmlApiUrl.password !== '' ||
    hmlApiUrl.pathname !== '/' ||
    hmlApiUrl.search !== '' ||
    hmlApiUrl.hash !== ''
  ) {
    throw new Error('HML_API_URL_INVALID');
  }
  return hmlApiUrl;
}

async function probeLedgerAccess(): Promise<boolean> {
  const baseUrl = validatedSupabaseBaseUrl();
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetch(
    new URL('/rest/v1/daily6_scheduler_dispatches?select=id&limit=0', baseUrl),
    {
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
      },
      signal: AbortSignal.timeout(10_000),
    },
  );
  return response.ok;
}

async function preflight(now: Date): Promise<Response> {
  validatedHmlApiUrl();
  if (!(await probeLedgerAccess())) {
    return json(503, { status: 'FAIL', errorClass: 'LEDGER_UNAVAILABLE' });
  }
  const [dispatchActor, githubAuthentication] = await Promise.all([
    githubAppDispatchActor(now),
    githubInstallationAuthentication(now),
  ]);
  const { token, workflowDispatchPermission } = githubAuthentication;
  const workflowResponse = await fetch(
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPOSITORY}/actions/workflows/${GITHUB_WORKFLOW}`,
    { headers: githubHeaders(token), signal: AbortSignal.timeout(10_000) },
  );
  if (!workflowResponse.ok)
    return json(503, { status: 'FAIL', errorClass: 'GITHUB_WORKFLOW_UNAVAILABLE' });
  return json(200, {
    schedulerAuth: 'PASS',
    githubAppAuth: 'PASS',
    dispatchActor,
    workflowDispatchPermission,
    workflowAccess: 'PASS',
    ledgerAccess: 'PASS',
    hmlConfiguration: 'PASS',
    sideEffects: 0,
  });
}

async function dispatch(now: Date): Promise<Response> {
  const slot = resolveNaturalSlot(now);
  if (!slot) return json(409, { status: 'FAIL_CLOSED', errorClass: 'OUTSIDE_NATURAL_SLOT_WINDOW' });

  try {
    await reapExpiredUnclaimedDispatches();
  } catch {
    return json(503, { status: 'FAIL_CLOSED', errorClass: 'LEDGER_RECONCILIATION_FAILED' });
  }

  const correlationId = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  try {
    await claimLedger(slot, correlationId, nonce);
  } catch (error) {
    const candidate = error instanceof Error ? error.message : '';
    const errorClass = [
      'LEDGER_IDENTITY_ALREADY_EXISTS',
      'GLOBAL_EXECUTION_FENCE_BUSY',
      'LEDGER_RESERVATION_INVALID_RESPONSE',
    ].includes(candidate)
      ? candidate
      : 'LEDGER_CLAIM_FAILED';
    const status =
      errorClass === 'LEDGER_IDENTITY_ALREADY_EXISTS' ||
      errorClass === 'GLOBAL_EXECUTION_FENCE_BUSY'
        ? 409
        : 503;
    return json(status, { status: 'FAIL_CLOSED', errorClass });
  }

  let token: string;
  try {
    const hmlApiUrl = validatedHmlApiUrl();
    await fetch(new URL('/health/live', hmlApiUrl), {
      method: 'GET',
      signal: AbortSignal.timeout(12_000),
    }).catch(() => undefined);
    ({ token } = await githubInstallationAuthentication(now));
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const errorClass = message.startsWith('HML_')
      ? 'HML_CONFIGURATION_REJECTED'
      : message.startsWith('GITHUB_APP_AUTH_5')
        ? 'GITHUB_UNAVAILABLE'
        : 'GITHUB_AUTH_REJECTED';
    if (!(await updateLedger(nonce, 'DISPATCH_REJECTED', null, errorClass).catch(() => false))) {
      return json(503, { status: 'FAIL_CLOSED', errorClass: 'LEDGER_UPDATE_FAILED' });
    }
    return json(503, { status: 'FAIL_CLOSED', errorClass });
  }

  try {
    const response = await fetch(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPOSITORY}/actions/workflows/${GITHUB_WORKFLOW}/dispatches`,
      {
        method: 'POST',
        headers: githubHeaders(token),
        body: JSON.stringify({
          ref: GITHUB_REF,
          inputs: {
            scheduled_at: slot.scheduledAt,
            correlation_id: correlationId,
            dispatch_nonce: nonce,
          },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );

    const { status, errorClass } = classifyGithubDispatch(response.status);

    if (!(await updateLedger(nonce, status, response.status, errorClass))) {
      return json(503, { status: 'FAIL_CLOSED', errorClass: 'LEDGER_UPDATE_FAILED' });
    }
    if (status !== 'DISPATCH_ACCEPTED') {
      return json(503, { status: 'FAIL_CLOSED', errorClass });
    }
    return json(202, { status: 'DISPATCH_ACCEPTED', correlationId });
  } catch {
    await updateLedger(nonce, 'DISPATCH_AMBIGUOUS', null, 'GITHUB_AMBIGUOUS').catch(() => false);
    return json(503, { status: 'FAIL_CLOSED', errorClass: 'GITHUB_AMBIGUOUS' });
  }
}

export async function handleSchedulerRequest(
  request: Request,
  now = new Date(),
): Promise<Response> {
  try {
    const expectedSecret = requiredEnv('DAILY6_SCHEDULER_INVOKE_SECRET');
    const actualSecret = request.headers.get('x-internal-scheduler-secret') ?? '';
    if (!(await secureSecretEquals(actualSecret, expectedSecret))) {
      return json(401, { status: 'FAIL_CLOSED', errorClass: 'AUTH_INVALID' });
    }
    if (request.method === 'GET') return await preflight(now);
    if (request.method === 'POST') return await dispatch(now);
    return json(405, { status: 'FAIL_CLOSED', errorClass: 'METHOD_NOT_ALLOWED' });
  } catch {
    return json(503, { status: 'FAIL_CLOSED', errorClass: 'INTERNAL_UNAVAILABLE' });
  }
}

if ((import.meta as ImportMeta & { main?: boolean }).main) {
  Deno.serve((request) => handleSchedulerRequest(request));
}
