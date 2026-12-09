import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const workflow = (
  await readFile(
    new URL('../../../.github/workflows/discovery-diagnostic.yml', import.meta.url),
    'utf8',
  )
).replace(/\r\n/gu, '\n');
const boundedReadOnlyPsql = await readFile(
  new URL('../../../scripts/bounded-readonly-psql.sh', import.meta.url),
  'utf8',
);
const admissionGuard = await readFile(
  new URL('./daily6-diagnostic-admission.ts', import.meta.url),
  'utf8',
);

const step = (name: string): string => {
  const start = workflow.indexOf(`      - name: ${name}`);
  if (start < 0) return '';
  const next = workflow.indexOf('\n      - ', start + 1);
  return workflow.slice(start, next < 0 ? workflow.length : next);
};

describe('discovery diagnostic workflow contract', () => {
  it('limits secret-bearing dispatches to main and the first workflow attempt', () => {
    expect(workflow).toContain(
      "if: ${{ github.ref == 'refs/heads/main' && github.run_attempt == 1 && github.actor == 'brunoferreirasalustiano' && inputs.confirm_stateful_diagnostic == true }}",
    );
    expect(workflow).toContain('test "$GITHUB_REF" = \'refs/heads/main\'');
    expect(workflow).toContain('test "${GITHUB_RUN_ATTEMPT:-1}" = \'1\'');
    expect(workflow).toContain('test "$GITHUB_ACTOR" = \'brunoferreirasalustiano\'');
  });

  it('requires explicit stateful confirmation and defaults to no provider or DB work', () => {
    const inputStart = workflow.indexOf('      confirm_stateful_diagnostic:');
    const jobGuard = workflow.slice(workflow.indexOf('  diagnostic:'));
    const jobStart = jobGuard.indexOf('\n    steps:');
    const jobBeforeSteps = jobGuard.slice(0, jobStart);

    expect(inputStart).toBeGreaterThanOrEqual(0);
    expect(workflow.slice(inputStart, workflow.indexOf('\n      category:', inputStart))).toContain(
      'default: false',
    );
    expect(workflow.slice(inputStart, workflow.indexOf('\n      category:', inputStart))).toContain(
      'type: boolean',
    );
    expect(jobBeforeSteps).toContain('inputs.confirm_stateful_diagnostic == true');
    expect(jobBeforeSteps).not.toContain('secrets.');
  });

  it('requires the checked-in operational SHA before checkout or credentials', async () => {
    const guardName = 'Validate HML SHA against checked-in operational pin';
    const guard = step(guardName);
    const guardStart = workflow.indexOf(`- name: ${guardName}`);
    const stepsStart = workflow.indexOf('\n    steps:\n');
    const stepsBody = workflow.slice(stepsStart);
    const firstStepMatch = /\n[ ]{6}- (?:name|uses|run):/u.exec(stepsBody);
    const firstStep =
      firstStepMatch === null
        ? -1
        : stepsStart + firstStepMatch.index + '\n      '.length;
    const targetGuard = workflow.indexOf(
      '- name: Validate trusted dispatch ref and HML targets before any credentialed call',
    );
    const checkout = workflow.indexOf('- name: Checkout exact deployed SHA');
    const firstSecret = workflow.indexOf('${{ secrets.');
    const firstCurl = workflow.indexOf('curl ');
    const firstDatabaseCall = workflow.indexOf('bounded-readonly-psql.sh');
    const firstProviderCredential = workflow.indexOf(
      'TAVILY_API_KEY: ${{ secrets.TAVILY_API_KEY }}',
    );
    const firstCollection = workflow.indexOf('-X POST "$HML_API_URL/collect"');
    const dispatcher = (
      await readFile(
        new URL('../../../.github/workflows/daily6-dispatcher.yml', import.meta.url),
        'utf8',
      )
    ).replace(/\r\n/gu, '\n');
    const operationalPin = dispatcher.match(/^[ ]{2}EXPECTED_OPERATIONAL_SHA: ([0-9a-f]{40})$/mu)?.[1];
    const approvedPin = guard.match(/APPROVED_HML_SHA: '([0-9a-f]{40})'/u)?.[1];
    const operationalPinDefinitions = [
      ...dispatcher.matchAll(/^[ ]{2}EXPECTED_OPERATIONAL_SHA:/gmu),
    ];
    const approvedPinDefinitions = [...guard.matchAll(/APPROVED_HML_SHA: '/gu)];
    const jobsStart = workflow.indexOf('\njobs:\n');
    const jobBlock = workflow.slice(jobsStart);
    const jobNames = [...jobBlock.matchAll(/^[ ]{2}([a-zA-Z0-9_-]+):$/gmu)].map((match) => match[1]);
    const scriptMarker = "node --input-type=module <<'APPROVED_HML_SHA_GUARD'";
    const scriptStartMarker = workflow.indexOf(scriptMarker);
    const scriptEndMarker = workflow.indexOf('\n          APPROVED_HML_SHA_GUARD', scriptStartMarker);

    expect(guardStart).toBeGreaterThanOrEqual(0);
    expect(stepsStart).toBeGreaterThanOrEqual(0);
    expect(firstStep).toBe(guardStart);
    expect(targetGuard).toBeGreaterThan(guardStart);
    expect(checkout).toBeGreaterThan(targetGuard);
    expect(firstSecret).toBeGreaterThan(guardStart);
    expect(firstSecret).toBeGreaterThan(targetGuard);
    expect(firstCurl).toBeGreaterThan(guardStart);
    expect(firstDatabaseCall).toBeGreaterThan(guardStart);
    expect(firstProviderCredential).toBeGreaterThan(guardStart);
    expect(firstCollection).toBeGreaterThan(guardStart);
    expect(jobsStart).toBeGreaterThanOrEqual(0);
    expect(operationalPinDefinitions).toHaveLength(1);
    expect(approvedPinDefinitions).toHaveLength(1);
    expect(jobNames).toEqual(['diagnostic']);
    expect(approvedPin).toBe(operationalPin);
    expect(guard).toContain('REQUESTED_HML_SHA: ${{ inputs.expected_sha }}');
    expect(guard).not.toContain('secrets.');
    expect(guard).not.toContain('vars.');
    expect(guard).not.toContain('curl ');
    expect(guard).not.toContain('psql ');
    expect(guard).not.toContain('continue-on-error: true');
    expect(guard).toContain('HML_SHA_APPROVAL=REJECTED_CONFIG');
    expect(guard).toContain('HML_SHA_APPROVAL=REJECTED_INPUT');
    expect(guard).toContain('HML_SHA_APPROVAL=REJECTED_MISMATCH');
    expect(guard).toContain('HML_SHA_APPROVAL=PASS');
    expect(scriptStartMarker).toBeGreaterThan(guardStart);
    expect(scriptEndMarker).toBeGreaterThan(scriptStartMarker);
    expect(guard).toContain("printf 'approved_sha=%s\\n' \"$REQUESTED_HML_SHA\" >> \"$GITHUB_OUTPUT\"");
    expect(workflow).toContain('ref: ${{ steps.sha_approval.outputs.approved_sha }}');
    expect(workflow).not.toContain('ref: ${{ inputs.expected_sha }}');
    expect(workflow).not.toContain('EXPECTED_SHA: ${{ inputs.expected_sha }}');

    const scriptStart = workflow.indexOf('\n', scriptStartMarker) + 1;
    const script = workflow
      .slice(scriptStart, scriptEndMarker)
      .split('\n')
      .map((line) => line.replace(/^ {10}/u, ''))
      .join('\n');
    const validate = (approved: string, requested: string) =>
      spawnSync(process.execPath, ['--input-type=module', '-e', script], {
        encoding: 'utf8',
        env: {
          PATH: process.env['PATH'],
          APPROVED_HML_SHA: approved,
          REQUESTED_HML_SHA: requested,
        },
      });

    const validSha = 'a'.repeat(40);
    const otherSha = 'b'.repeat(40);
    const accepted = validate(validSha, validSha);
    const malformedApproval = validate('not-a-sha', validSha);
    const missingApproval = validate('', validSha);
    const mismatchedInput = validate(validSha, otherSha);
    const malformedInput = validate(validSha, 'not-a-sha');

    expect(accepted.status).toBe(0);
    expect(malformedApproval.status).not.toBe(0);
    expect(missingApproval.status).not.toBe(0);
    expect(mismatchedInput.status).not.toBe(0);
    expect(malformedInput.status).not.toBe(0);
    expect(String(mismatchedInput.stderr)).not.toContain(validSha);
    expect(String(mismatchedInput.stderr)).not.toContain(otherSha);
  });

  it('scopes each credential to only the steps that consume it', () => {
    const jobEnvStart = workflow.indexOf('    env:', workflow.indexOf('jobs:\n'));
    const stepsStart = workflow.indexOf('\n\n    steps:', jobEnvStart);
    const jobEnv = workflow.slice(jobEnvStart, stepsStart);
    expect(jobEnvStart).toBeGreaterThanOrEqual(0);
    expect(stepsStart).toBeGreaterThan(jobEnvStart);
    expect(jobEnv).not.toContain('secrets.');

    expect(
      step('Validate trusted dispatch ref and HML targets before any credentialed call'),
    ).toContain('DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}');
    expect(step('Checkout control-plane safety guards')).toContain('ref: ${{ github.sha }}');
    expect(step('Checkout control-plane safety guards')).toContain('path: control-plane');
    expect(step('Verify exact SHA and non-commercial boundary')).not.toContain('secrets.');
    expect(step('Checkout exact deployed SHA')).not.toContain('secrets.');
    expect(step('Verify hosted readiness and diagnostic preflight')).toContain(
      'HML_COLLECTION_TOKEN: ${{ secrets.HML_COLLECTION_TOKEN }}',
    );
    expect(step('Validate bounded worker configuration before enqueue')).toContain(
      'TAVILY_API_KEY: ${{ secrets.TAVILY_API_KEY }}',
    );
    expect(step('Validate bounded worker database identity before enqueue')).toContain(
      'DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
    expect(step('Capture commercial side-effect baseline')).toContain(
      'DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
    expect(step('Enqueue isolated diagnostic collection')).toContain(
      'HML_COLLECTION_TOKEN: ${{ secrets.HML_COLLECTION_TOKEN }}',
    );
    expect(step('Run bounded diagnostic worker')).toContain(
      'TAVILY_API_KEY: ${{ secrets.TAVILY_API_KEY }}',
    );
    expect(step('Verify zero commercial effects on every exit path')).toContain(
      'DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
    expect(step('Verify terminal diagnostic state')).toContain(
      'DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
  });

  it('validates the allowlisted HML API host and database project before credential use', () => {
    const guardStart = workflow.indexOf(
      '- name: Validate trusted dispatch ref and HML targets before any credentialed call',
    );
    const checkout = workflow.indexOf('- name: Checkout exact deployed SHA');
    const firstBearer = workflow.indexOf('Authorization: Bearer $HML_COLLECTION_TOKEN');
    const firstDatabaseConnection = workflow.indexOf('bounded-readonly-psql.sh');
    expect(guardStart).toBeGreaterThanOrEqual(0);
    expect(checkout).toBeGreaterThan(guardStart);
    expect(firstBearer).toBeGreaterThan(guardStart);
    expect(firstDatabaseConnection).toBeGreaterThan(guardStart);
    expect(workflow).toContain("'https://lead-finder-api-hml.onrender.com'");
    expect(workflow).toContain("const expectedProjectRef = 'ondvzdvlwntrnieodifi'");
    const guard = workflow.slice(guardStart, checkout);
    expect(guard).toContain('HML_API_TARGET=REJECTED');
    expect(guard).not.toContain('curl ');
    expect(guard).not.toContain('psql ');

    const start = workflow.indexOf("node --input-type=module <<'HML_TARGET_GUARD'");
    const end = workflow.indexOf('\n          HML_TARGET_GUARD', start);
    expect(start).toBeGreaterThan(guardStart);
    expect(end).toBeGreaterThan(start);
    const scriptStart = workflow.indexOf('\n', start) + 1;
    const script = workflow
      .slice(scriptStart, end)
      .split('\n')
      .map((line) => line.replace(/^ {10}/u, ''))
      .join('\n');

    const validate = (databaseUrl: string) =>
      spawnSync(process.execPath, ['--input-type=module', '-e', script], {
        encoding: 'utf8',
        env: { PATH: process.env['PATH'], DATABASE_URL: databaseUrl },
      });

    const validDirect = validate(
      'postgresql://lead_finder_discovery_runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
    );
    const validPooler = validate(
      'postgresql://lead_finder_discovery_runtime.ondvzdvlwntrnieodifi:synthetic@aws-0-us-east-1.pooler.supabase.com:6543/postgres',
    );
    const wrongProject = validate(
      'postgresql://lead_finder_discovery_runtime:synthetic@db.otherref.supabase.co:5432/postgres',
    );
    const wrongRole = validate(
      'postgresql://postgres:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
    );
    const queryOverride = validate(
      'postgresql://lead_finder_discovery_runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?user=postgres',
    );

    expect(validDirect.status).toBe(0);
    expect(validPooler.status).toBe(0);
    expect(wrongProject.status).not.toBe(0);
    expect(wrongRole.status).not.toBe(0);
    expect(queryOverride.status).not.toBe(0);
    expect(String(wrongProject.stderr)).not.toContain('otherref');
    expect(String(wrongRole.stderr)).not.toContain('postgres:synthetic');
  });

  it('is manual, exact-SHA bound, non-commercial, and bounded', () => {
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).not.toContain('schedule:');
    expect(workflow).toContain('permissions:\n  contents: read');
    expect(workflow).toContain('group: daily6-discovery-diagnostic');
    expect(workflow).toContain('ref: ${{ steps.sha_approval.outputs.approved_sha }}');
    expect(workflow).toContain('REQUEST_MODE=DIAGNOSTIC');
    expect(workflow).toContain('COMMERCIAL_SLOT=NONE');
    expect(workflow).toContain('WORKER_MODE: oneshot');
    expect(workflow).toContain("MAX_JOBS_PER_RUN: '1'");
    expect(workflow).toContain("REAL_SEND_ENABLED: 'false'");
    expect(workflow).toContain("REAL_PROVIDERS_ENABLED: 'false'");
    expect(workflow).toContain('DAILY6_QUOTA_CONSUMED=0');
    expect(workflow).toContain('REAL_EMAIL_PROVIDER_CALLS=0');
    expect(workflow).toContain('WHATSAPP_SENT=0');
    expect(workflow).toContain(
      "Verify zero commercial effects on every exit path\n        if: ${{ always() && steps.baseline.outcome == 'success' }}",
    );
    expect(workflow).toContain('COMMERCIAL_SIDE_EFFECT_AUDIT=NOT_VERIFIED_BASELINE_UNAVAILABLE');
    expect(workflow).toContain('test -n "${COMMERCIAL_BASELINE:-}"');
    expect(workflow).toContain('COMMERCIAL_SIDE_EFFECTS=0');
    expect(workflow).toContain('id: identity');
    expect(workflow).toContain('id: enqueue');
    expect(workflow).toContain(
      "if: ${{ always() && steps.identity.outcome == 'success' && steps.enqueue.outcome != 'skipped' }}",
    );
    expect(workflow).toContain('DIAGNOSTIC_COLLECTION_STATE=PARTIAL');
    expect(workflow).toContain('DIAGNOSTIC_COLLECTION_STATE=FAILED');
    expect(workflow).toContain('DIAGNOSTIC_COLLECTION_STATE=NOT_FOUND');
    expect(workflow).toContain('DIAGNOSTIC_COLLECTION_STATE=UNKNOWN');
    expect(workflow).not.toContain('echo "$row"');
    expect(workflow).toContain('.hostedCommitSha == $expected_sha');
    expect(workflow).toContain('parseWorkerConfig(process.env)');
    expect(workflow).toContain("database_user\" != 'lead_finder_discovery_runtime'");
    expect(workflow).toContain('database/security/check_discovery_worker_capabilities.sql');
    expect(workflow).toContain('DISCOVERY_DATABASE_CAPABILITIES=PASS');
    expect(workflow).toContain('Generate isolated diagnostic identity');
    expect(workflow).toContain('REQUEST_IDENTITY=$request_identity');
    expect(workflow).toContain('for readiness_attempt in 1 2 3; do');
    expect(workflow).toContain('node apps/worker/dist/index.js >"$worker_log" 2>&1');
    expect(workflow).not.toContain('tee worker.log');
    expect(workflow).not.toContain('cat "$worker_log"');
    expect(workflow).toContain('DIAGNOSTIC_ENQUEUE_RECONCILED=PASS');
    expect(workflow).toContain('DIAGNOSTIC_ENQUEUE_FAILURE_CLASS=UNCOMMITTED_OR_UNKNOWN');
    expect(workflow.match(/-X POST "\$HML_API_URL\/collect"/gu)).toHaveLength(1);
    expect(workflow).toContain(
      "printf '%s\\n' \"select status from public.collection_jobs where request_identity = :'request_identity';\"",
    );
    expect(workflow).toContain(
      "printf '%s\\n' \"select request_mode,status,coalesce(error,'NONE') from public.collection_jobs where request_identity = :'request_identity';\"",
    );
    expect(workflow).toContain('timeout --kill-after=30s 15m node apps/worker/dist/index.js');
    expect(workflow).toContain('Protect natural Daily-6 windows before diagnostic work');
    expect(workflow).toContain(
      './node_modules/.bin/tsx control-plane/packages/shared/src/daily6-diagnostic-admission.ts',
    );
    expect(admissionGuard).toContain('DIAGNOSTIC_ADMISSION_REASON=DAILY6_SLOT_WINDOW');
    expect(workflow).not.toContain('psql "$DATABASE_URL"');
    expect(workflow.match(/bash control-plane\/scripts\/bounded-readonly-psql\.sh/gu)).toHaveLength(
      6,
    );
    expect(boundedReadOnlyPsql).toContain('PGCONNECT_TIMEOUT=10');
    expect(boundedReadOnlyPsql).toContain(
      "PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=15000'",
    );
    expect(boundedReadOnlyPsql).toContain('timeout --kill-after=5s 45s psql');
    expect(workflow).toContain("worker_failure_class='WORKER_TIMEOUT'");
    expect(workflow.match(/get_diagnostic_commercial_snapshot\(\)/gu)).toHaveLength(2);
    expect(workflow).not.toMatch(
      /select count\(\*\) from public\.(daily6_batches|daily6_send_ledger|campaign_outbox|pilot_manual_email_send_attempts)/u,
    );
    expect(workflow).not.toContain('PII_SAFE_TELEMETRY=PASS');
    expect(workflow).not.toMatch(/secrets\.GMAIL|secrets\.WHATSAPP/u);
    expect(workflow).not.toContain('daily6-v1');
    expect(workflow).toContain("echo 'DIAGNOSTIC_TARGET_GUARD=PASS'");

    const identityGeneration = workflow.indexOf('Generate isolated diagnostic identity');
    const configValidation = workflow.indexOf(
      'Validate bounded worker configuration before enqueue',
    );
    const databaseValidation = workflow.indexOf(
      'Validate bounded worker database identity before enqueue',
    );
    const baseline = workflow.indexOf('Capture commercial side-effect baseline');
    const enqueue = workflow.indexOf('Enqueue isolated diagnostic collection');
    const admission = workflow.indexOf('Protect natural Daily-6 windows before diagnostic work');
    expect(identityGeneration).toBeGreaterThan(-1);
    expect(configValidation).toBeGreaterThan(identityGeneration);
    expect(databaseValidation).toBeGreaterThan(configValidation);
    expect(baseline).toBeGreaterThan(databaseValidation);
    expect(enqueue).toBeGreaterThan(baseline);
    expect(admission).toBeGreaterThan(-1);
    expect(admission).toBeLessThan(
      workflow.indexOf('Verify hosted readiness and diagnostic preflight'),
    );
    expect(admission).toBeLessThan(identityGeneration);
  });
});
