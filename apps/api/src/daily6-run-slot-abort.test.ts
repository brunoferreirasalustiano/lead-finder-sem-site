import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@lead-finder/database';
import { buildApp } from './app.js';
import { permissions } from './auth.js';

const token = 'synthetic-daily6-abort-test-token';
const operationalSha = 'a'.repeat(40);

describe('Daily-6 run-slot HTTP disconnect semantics', () => {
  it('continues the server handler after the client aborts its request', async () => {
    let releaseFirstQuery!: () => void;
    let signalFirstQueryStarted!: () => void;
    const firstQueryGate = new Promise<void>((resolve) => {
      releaseFirstQuery = resolve;
    });
    const firstQueryStarted = new Promise<void>((resolve) => {
      signalFirstQueryStarted = resolve;
    });

    const execute = vi
      .fn()
      .mockImplementationOnce(async () => {
        signalFirstQueryStarted();
        await firstQueryGate;
        return [];
      })
      .mockResolvedValueOnce([
        {
          job_exists: true,
          status: 'FAILED',
          error: null,
          attempt_count: 1,
        },
      ]);
    const db = { execute } as unknown as Database;
    const deliver = vi.fn().mockRejectedValue(new Error('must not be called in this test'));
    const searchSent = vi.fn().mockResolvedValue({ state: 'UNKNOWN' as const });
    const app = buildApp(db, {
      authentication: { token, principalPermissions: permissions },
      daily6PilotEnabled: true,
      expectedOperationalSha: operationalSha,
      daily6SlotRuntime: {
        enabled: true,
        realSendEnabled: true,
        manualEmailSendEnabled: true,
        killSwitchEnabled: false,
        sender: 'leadfinderbrasil@gmail.com',
        fingerprintKey: 'synthetic-only-fingerprint-key',
        operationalSha,
        deliver,
        searchSent,
      },
    });

    try {
      const address = await app.listen({ host: '127.0.0.1', port: 0 });
      const controller = new AbortController();
      const request = fetch(`${address}/internal/daily6/run-slot`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          date: '2026-12-07',
          slot: '09',
          city: 'Campinas',
          policyVersion: 'daily6-v1',
          expectedOperationalSha: operationalSha,
        }),
        signal: controller.signal,
      });

      await firstQueryStarted;
      controller.abort();
      await expect(request).rejects.toMatchObject({ name: 'AbortError' });

      releaseFirstQuery();
      await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2));
      expect(deliver).not.toHaveBeenCalled();
      expect(searchSent).not.toHaveBeenCalled();
    } finally {
      releaseFirstQuery();
      await app.close();
    }
  });
});
