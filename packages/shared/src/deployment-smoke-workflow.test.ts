import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const workflow = (
  await readFile(
    new URL('../../../.github/workflows/deployment-smoke.yml', import.meta.url),
    'utf8',
  )
).replace(/\r\n/g, '\n');

const publishJobStart = workflow.indexOf('  publish-post-merge-status:');
const smokeJob = workflow.slice(workflow.indexOf('jobs:'), publishJobStart);
const publishJob = workflow.slice(publishJobStart);
const permissionsStart = workflow.indexOf('\npermissions:');
const permissionsEnd = workflow.indexOf('\nconcurrency:', permissionsStart);
const workflowPermissions = workflow.slice(permissionsStart, permissionsEnd);

describe('deployment smoke workflow permissions', () => {
  it('does not persist a write-capable token while running PR-controlled smoke code', () => {
    expect(publishJobStart).toBeGreaterThan(0);
    expect(permissionsStart).toBeGreaterThan(0);
    expect(workflowPermissions.trim()).toBe('permissions:\n  contents: read');
    expect(workflowPermissions).not.toContain('statuses: write');
    expect(smokeJob).toContain('    permissions:\n      contents: read\n');
    expect(smokeJob).toContain('          persist-credentials: false');
    expect(smokeJob).not.toContain('statuses: write');
    expect(smokeJob).toContain('run: scripts/production-deploy-smoke.sh');
  });

  it('limits status-write permission to a push-only publisher without checkout', () => {
    expect(publishJob).toContain("if: github.event_name == 'push' && always()");
    expect(publishJob).toContain('    permissions:\n      statuses: write\n');
    expect(publishJob).toContain('needs: first-and-update-deploy');
    expect(publishJob).toContain('JOB_STATUS: ${{ needs.first-and-update-deploy.result }}');
    expect(publishJob).not.toContain('actions/checkout');
  });
});
