import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const workflow = (
  await readFile(new URL('../../../.github/workflows/discovery-pilot.yml', import.meta.url), 'utf8')
).replace(/\r\n/gu, '\n');

describe('bounded discovery pilot workflow', () => {
  it('retires the unsafe legacy workflow without credentials or hosted side effects', () => {
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).not.toContain('schedule:');
    expect(workflow).toContain('DISCOVERY_PILOT=RETIRED');
    expect(workflow).toContain('Use the reviewed discovery-diagnostic workflow');
    expect(workflow).not.toContain('secrets.');
    expect(workflow).not.toContain('/collect');
    expect(workflow).not.toContain('psql ');
    expect(workflow).not.toContain('TAVILY_API_KEY');
    expect(workflow).not.toContain('apps/worker');
  });

  it('keeps the retired job limited to the default branch and read-only contents permission', () => {
    expect(workflow).toContain("if: ${{ github.ref == 'refs/heads/main' }}");
    expect(workflow).toContain('permissions:\n  contents: read');
    expect(workflow).not.toContain('concurrency:');
  });
});
