import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { handleSchedulerRequest } from './index.js';

const invokeSecret = 'scheduler-invoke-secret-that-is-long-enough';
const now = new Date('2026-08-28T16:07:01Z');

async function privateKeyPem(): Promise<string> {
  const keys = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const bytes = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const encoded = btoa(binary)
    .match(/.{1,64}/gu)
    ?.join('\n');
  return `-----BEGIN PRIVATE KEY-----\n${encoded}\n-----END PRIVATE KEY-----`;
}

function request(method: 'GET' | 'POST', secret = invokeSecret): Request {
  return new Request('https://project.supabase.co/functions/v1/daily6-github-scheduler', {
    method,
    headers: { 'x-internal-scheduler-secret': secret },
  });
}

describe('Daily-6 Supabase scheduler handler', () => {
  let env: Record<string, string>;

  beforeEach(async () => {
    env = {
      DAILY6_SCHEDULER_INVOKE_SECRET: invokeSecret,
      DAILY6_GITHUB_APP_ID: '12345',
      DAILY6_GITHUB_APP_INSTALLATION_ID: '67890',
      DAILY6_GITHUB_APP_PRIVATE_KEY_PKCS8: await privateKeyPem(),
      DAILY6_HML_API_URL: 'https://lead-finder-api-hml.onrender.com/',
      SUPABASE_URL: 'https://ondvzdvlwntrnieodifi.supabase.co/',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-only',
    };
    vi.stubGlobal('Deno', { env: { get: (name: string) => env[name] } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('fails closed without configuration while keeping the response sanitized', async () => {
    delete env.DAILY6_SCHEDULER_INVOKE_SECRET;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('GET'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'INTERNAL_UNAVAILABLE',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid invocation secret before any network request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('GET', 'wrong-secret'), now);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'AUTH_INVALID',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('proves read-only ledger, HML configuration and GitHub workflow access in preflight', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('daily6_scheduler_dispatches?select=id&limit=0')) {
        expect(init?.method).toBeUndefined();
        return Response.json([]);
      }
      if (url === 'https://api.github.com/app') {
        return Response.json({ id: 12345, slug: 'lfb-daily6-hml-scheduler' });
      }
      if (url.includes('/app/installations/')) {
        return Response.json({ token: 't'.repeat(20), permissions: { actions: 'write' } });
      }
      if (url.includes('/actions/workflows/daily6-dispatcher.yml')) return Response.json({ id: 1 });
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('GET'), now);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      schedulerAuth: 'PASS',
      githubAppAuth: 'PASS',
      dispatchActor: 'lfb-daily6-hml-scheduler[bot]',
      workflowDispatchPermission: 'PASS',
      workflowAccess: 'PASS',
      ledgerAccess: 'PASS',
      hmlConfiguration: 'PASS',
      sideEffects: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/rpc/reap_'))).toBe(
      false,
    );
  });

  it('fails closed when GitHub returns an App identity that does not match configuration', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('daily6_scheduler_dispatches?select=id&limit=0')) return Response.json([]);
      if (url === 'https://api.github.com/app') {
        return Response.json({ id: 99999, slug: 'different-app' });
      }
      if (url.includes('/app/installations/')) {
        return Response.json({ token: 't'.repeat(20), permissions: { actions: 'write' } });
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('GET'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'INTERNAL_UNAVAILABLE',
    });
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/dispatches'))).toBe(
      false,
    );
  });

  it('fails closed when the installation token lacks Actions write permission', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('daily6_scheduler_dispatches?select=id&limit=0')) return Response.json([]);
      if (url === 'https://api.github.com/app') {
        return Response.json({ id: 12345, slug: 'lfb-daily6-hml-scheduler' });
      }
      if (url.includes('/app/installations/')) {
        return Response.json({ token: 't'.repeat(20), permissions: { actions: 'read' } });
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('GET'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'INTERNAL_UNAVAILABLE',
    });
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/actions/workflows/daily6-dispatcher.yml'),
      ),
    ).toBe(false);
  });

  it('rejects a non-HML Supabase URL before sending the service-role credential', async () => {
    env.SUPABASE_URL = 'https://example.com/';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('GET'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'INTERNAL_UNAVAILABLE',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('records invalid HML configuration as rejected before any GitHub dispatch', async () => {
    env.DAILY6_HML_API_URL = 'https://example.com/';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json([{ reservation_status: 'CLAIMED' }]);
      }
      if (init?.method === 'PATCH') return Response.json([{ status: 'DISPATCH_REJECTED' }]);
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'HML_CONFIGURATION_REJECTED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/dispatches'))).toBe(
      false,
    );
  });

  it('fails closed when a ledger transition returns an unexpected row', async () => {
    env.DAILY6_HML_API_URL = 'https://example.com/';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json([{ reservation_status: 'CLAIMED' }]);
      }
      if (init?.method === 'PATCH') return Response.json([{ status: 'CLAIMED' }]);
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_UPDATE_FAILED',
    });
  });

  it('durably rejects a new identity while another global execution owns the fence', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json([{ reservation_status: 'GLOBAL_EXECUTION_FENCE_BUSY' }]);
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'GLOBAL_EXECUTION_FENCE_BUSY',
    });
    expect(
      fetchMock.mock.calls.filter(([input]) =>
        String(input).includes('/rpc/reserve_daily6_scheduler_dispatch'),
      ),
    ).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/dispatches'))).toBe(
      false,
    );
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/health/live'))).toBe(
      false,
    );
  });

  it('does not re-dispatch an identity already present in the immutable ledger', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json([{ reservation_status: 'IDENTITY_ALREADY_EXISTS' }]);
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_IDENTITY_ALREADY_EXISTS',
    });
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('api.github.com'))).toBe(
      false,
    );
  });

  it('fails closed with the legacy schema when the reservation RPC is unavailable', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return new Response('{"message":"function not found"}', { status: 404 });
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_CLAIM_FAILED',
    });
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('api.github.com'))).toBe(
      false,
    );
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/rest/v1/daily6_scheduler_dispatches'),
      ),
    ).toBe(false);
  });

  it('fails closed on a database reservation-window rejection before GitHub dispatch', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json(
          { code: 'P0001', message: 'DAILY6_SCHEDULER_RESERVATION_OUTSIDE_WINDOW' },
          { status: 400 },
        );
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_CLAIM_FAILED',
    });
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/dispatches'))).toBe(
      false,
    );
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/health/live'))).toBe(
      false,
    );
  });

  it('fails closed on reservation ACL denial without a legacy insert or GitHub dispatch', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json(
          {
            code: '42501',
            message: 'permission denied for function reserve_daily6_scheduler_dispatch',
          },
          { status: 403 },
        );
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_CLAIM_FAILED',
    });
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('api.github.com'))).toBe(
      false,
    );
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/rest/v1/daily6_scheduler_dispatches'),
      ),
    ).toBe(false);
  });

  it('does not redispatch after the reservation committed but its HTTP response was lost', async () => {
    let committed = false;
    const reservationNonces: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        const body = JSON.parse(String(init?.body)) as { p_dispatch_nonce: string };
        reservationNonces.push(body.p_dispatch_nonce);
        if (committed) return Response.json([{ reservation_status: 'IDENTITY_ALREADY_EXISTS' }]);
        committed = true;
        throw new Error('synthetic response loss after commit');
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await handleSchedulerRequest(request('POST'), now);
    expect(first.status).toBe(503);
    await expect(first.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_CLAIM_FAILED',
    });

    const second = await handleSchedulerRequest(request('POST'), now);
    expect(second.status).toBe(409);
    await expect(second.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_IDENTITY_ALREADY_EXISTS',
    });
    expect(reservationNonces).toHaveLength(2);
    expect(new Set(reservationNonces).size).toBe(2);
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('api.github.com'))).toBe(
      false,
    );
  });

  it('sanitizes a malformed reservation response and stops before GitHub', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return new Response('{not-json', { status: 200 });
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_RESERVATION_INVALID_RESPONSE',
    });
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('api.github.com'))).toBe(
      false,
    );
  });

  it('fails closed on an unknown reservation result before any GitHub request', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json([{ reservation_status: 'UNKNOWN' }]);
      }
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_RESERVATION_INVALID_RESPONSE',
    });
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('api.github.com'))).toBe(
      false,
    );
  });

  it('accepts the legitimate race where the workflow claims the ledger before the Edge PATCH', async () => {
    let reservationPayload: Record<string, unknown> | undefined;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        expect(init?.method).toBe('POST');
        reservationPayload = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Response.json([{ reservation_status: 'CLAIMED' }]);
      }
      if (url.includes('/health/live')) return new Response(null, { status: 200 });
      if (url.includes('/app/installations/')) {
        return Response.json({ token: 't'.repeat(20), permissions: { actions: 'write' } });
      }
      if (url.endsWith('/dispatches')) return new Response(null, { status: 204 });
      if (init?.method === 'PATCH') return Response.json([]);
      if (url.includes('select=status')) return Response.json([{ status: 'WORKFLOW_CLAIMED' }]);
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(202);
    expect(reservationPayload).toMatchObject({
      p_request_identity: '2026-08-28|13|campinas-sp|daily6-v1',
      p_scheduled_at: '2026-08-28T16:07:00Z',
    });
    await expect(response.json()).resolves.toMatchObject({ status: 'DISPATCH_ACCEPTED' });
    expect(
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/dispatches')),
    ).toHaveLength(1);
  });

  it('does not retry an ambiguous GitHub dispatch', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/rpc/reap_daily6_unclaimed_dispatches')) return Response.json(0);
      if (url.includes('/rpc/reserve_daily6_scheduler_dispatch')) {
        return Response.json([{ reservation_status: 'CLAIMED' }]);
      }
      if (url.includes('/health/live')) return new Response(null, { status: 200 });
      if (url.includes('/app/installations/')) {
        return Response.json({ token: 't'.repeat(20), permissions: { actions: 'write' } });
      }
      if (url.endsWith('/dispatches')) throw new DOMException('timed out', 'TimeoutError');
      if (init?.method === 'PATCH') return Response.json([{ status: 'DISPATCH_AMBIGUOUS' }]);
      throw new Error(`UNEXPECTED_FETCH:${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'GITHUB_AMBIGUOUS',
    });
    expect(
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/dispatches')),
    ).toHaveLength(1);
  });

  it('does not mutate the ledger outside the natural slot window', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(
      request('POST'),
      new Date('2026-08-28T23:30:00Z'),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'OUTSIDE_NATURAL_SLOT_WINDOW',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not create or dispatch a slot when stale-row reconciliation fails', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ message: 'sanitized test failure' }, { status: 500 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_RECONCILIATION_FAILED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/dispatches'))).toBe(
      false,
    );
  });

  it('fails closed on an invalid reconciliation count without claiming or dispatching', async () => {
    const fetchMock = vi.fn(async () => Response.json('2'));
    vi.stubGlobal('fetch', fetchMock);

    const response = await handleSchedulerRequest(request('POST'), now);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      status: 'FAIL_CLOSED',
      errorClass: 'LEDGER_RECONCILIATION_FAILED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('on_conflict='))).toBe(
      false,
    );
    expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith('/dispatches'))).toBe(
      false,
    );
  });
});
