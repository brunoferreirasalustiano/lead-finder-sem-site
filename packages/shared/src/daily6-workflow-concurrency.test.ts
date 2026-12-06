import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const readWorkflow = async (path: string): Promise<string> =>
  (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r\n/gu, '\n');

const dispatcherWorkflow = await readWorkflow('../../../.github/workflows/daily6-dispatcher.yml');
const diagnosticWorkflow = await readWorkflow(
  '../../../.github/workflows/discovery-diagnostic.yml',
);

describe('Daily-6 shared workflow concurrency', () => {
  it('preserves pending natural slots instead of replacing them with diagnostics', () => {
    const sharedQueueContract =
      /concurrency:\n(?:[ ]{2}#.*\n)*[ ]{2}group: daily6-dispatcher\n[ ]{2}queue: max\n[ ]{2}cancel-in-progress: false/u;

    expect(dispatcherWorkflow).toMatch(sharedQueueContract);
    expect(diagnosticWorkflow).toMatch(sharedQueueContract);
  });
});
