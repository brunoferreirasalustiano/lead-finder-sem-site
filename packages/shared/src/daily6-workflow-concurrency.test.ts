import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const readWorkflow = async (path: string): Promise<string> =>
  (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/gu, '\n');

const dispatcherWorkflow = await readWorkflow('../../../.github/workflows/daily6-dispatcher.yml');
const diagnosticWorkflow = await readWorkflow(
  '../../../.github/workflows/discovery-diagnostic.yml',
);

describe('Daily-6 shared workflow concurrency', () => {
  it('keeps diagnostics out of the natural dispatcher queue', () => {
    const concurrencyGroup = (workflow: string): string | undefined =>
      /^[\x20]{2}group: ([a-z0-9-]+)$/mu.exec(workflow)?.[1];

    expect(dispatcherWorkflow).toMatch(
      /concurrency:\n(?:[ ]{2}#.*\n)*[ ]{2}group: daily6-dispatcher\n[ ]{2}queue: max\n[ ]{2}cancel-in-progress: false/u,
    );
    expect(diagnosticWorkflow).toMatch(
      /concurrency:\n(?:[ ]{2}#.*\n)*[ ]{2}group: daily6-discovery-diagnostic\n[ ]{2}queue: max\n[ ]{2}cancel-in-progress: false/u,
    );
    expect(concurrencyGroup(diagnosticWorkflow)).not.toBe(concurrencyGroup(dispatcherWorkflow));
  });

  it('bounds diagnostic admission before any stateful work using the dispatcher window contract', () => {
    const admission = diagnosticWorkflow.indexOf(
      '- name: Protect natural Daily-6 windows before diagnostic work',
    );
    const readiness = diagnosticWorkflow.indexOf(
      '- name: Verify hosted readiness and diagnostic preflight',
    );
    const firstProviderWrite = diagnosticWorkflow.indexOf(
      '- name: Enqueue isolated diagnostic collection',
    );
    const post = diagnosticWorkflow.indexOf(
      'curl --fail-with-body --silent --show-error --max-time 30',
      firstProviderWrite,
    );

    expect(admission).toBeGreaterThanOrEqual(0);
    expect(admission).toBeLessThan(readiness);
    expect(admission).toBeLessThan(firstProviderWrite);
    expect(post).toBeGreaterThan(firstProviderWrite);
    expect(diagnosticWorkflow).toContain(
      'run: ./node_modules/.bin/tsx control-plane/packages/shared/src/daily6-diagnostic-admission.ts',
    );
    expect(dispatcherWorkflow).toContain("'09:07') slot='09'; deadline_local='13:00:00'");
    expect(dispatcherWorkflow).toContain("'13:07') slot='13'; deadline_local='15:00:00'");
    expect(dispatcherWorkflow).toContain("'16:07') slot='16'; deadline_local='20:00:00'");
    expect(dispatcherWorkflow).toContain('timeout-minutes: 45');
    expect(diagnosticWorkflow).toContain('timeout-minutes: 30');
  });
});
