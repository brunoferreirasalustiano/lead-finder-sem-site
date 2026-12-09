import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const workflow = (
  await readFile(
    new URL('../../../.github/workflows/daily6-dispatcher.yml', import.meta.url),
    'utf8',
  )
).replace(/\r\n/gu, '\n');
const hmlTargetGuardPath = fileURLToPath(
  new URL('../../../scripts/assert-hml-database-target.js', import.meta.url),
);

const validateHmlTargets = (
  apiUrl: string,
  databaseUrl: string | undefined,
  args: string[] = [],
) => {
  const env: NodeJS.ProcessEnv = { ...process.env, HML_API_URL: apiUrl };
  if (databaseUrl === undefined) delete env.DATABASE_URL;
  else env.DATABASE_URL = databaseUrl;

  return spawnSync(process.execPath, [hmlTargetGuardPath, ...args], {
    encoding: 'utf8',
    env,
  });
};

const step = (name: string): string => {
  const start = workflow.indexOf(`      - name: ${name}`);
  if (start < 0) return '';
  const next = workflow.indexOf('\n      - ', start + 1);
  return workflow.slice(start, next < 0 ? workflow.length : next);
};

const gateStart = workflow.indexOf('- name: Verify Daily-6 operational authorization gate');
const postStart = workflow.indexOf('- name: Run one authenticated native Daily-6 slot');
const gate = workflow.slice(gateStart, postStart);

describe('native Daily-6 scheduler authorization gate', () => {
  it('scopes runtime credentials to the steps that consume them', () => {
    const jobEnvStart = workflow.indexOf('    env:', workflow.indexOf('jobs:\n  dispatch:'));
    const stepsStart = workflow.indexOf('\n    steps:', jobEnvStart);
    const jobEnv = workflow.slice(jobEnvStart, stepsStart);
    expect(jobEnvStart).toBeGreaterThanOrEqual(0);
    expect(stepsStart).toBeGreaterThan(jobEnvStart);
    expect(jobEnv).not.toContain('secrets.');
    expect(jobEnv).toContain('PGSSLMODE: require');

    expect(step('Verify loaded Daily-6 runtime contract')).toContain(
      'HML_DAILY6_TOKEN: ${{ secrets.HML_DAILY6_TOKEN }}',
    );
    expect(step('Verify dedicated discovery authentication')).toContain(
      'HML_COLLECTION_TOKEN: ${{ secrets.HML_COLLECTION_TOKEN }}',
    );
    expect(step('Verify fresh Daily-6 identity')).toContain(
      'HML_DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
    expect(step('Claim one Supabase scheduler dispatch')).toContain(
      'HML_DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
    expect(step('Build the bounded discovery worker')).not.toContain('secrets.');
    expect(step('Validate bounded discovery worker configuration before enqueue')).toContain(
      'TAVILY_API_KEY: ${{ secrets.TAVILY_API_KEY }}',
    );
    expect(step('Enqueue one bounded Daily-6 discovery job')).toContain(
      'HML_COLLECTION_TOKEN: ${{ secrets.HML_COLLECTION_TOKEN }}',
    );
    expect(step('Run one bounded discovery and enrichment worker')).toContain(
      'DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
    expect(step('Require terminal collection before selection')).toContain(
      'HML_DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
    expect(step('Run one authenticated native Daily-6 slot')).toContain(
      'HML_DAILY6_TOKEN: ${{ secrets.HML_DAILY6_TOKEN }}',
    );
    expect(step('Finalize Supabase scheduler dispatch')).toContain(
      'HML_DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}',
    );
  });

  it('confirms the HML API and Supabase project/role before credentialed calls', () => {
    const targetStart = workflow.indexOf(
      '- name: Validate HML API and database targets before credentialed calls',
    );
    const readinessStart = workflow.indexOf('- name: Verify HML readiness');
    const firstBearer = workflow.indexOf('Authorization: Bearer $HML_DAILY6_TOKEN');
    const firstDatabaseCall = workflow.indexOf('psql "$HML_DATABASE_URL"');
    const targetStep = step('Validate HML API and database targets before credentialed calls');

    expect(targetStart).toBeGreaterThanOrEqual(0);
    expect(readinessStart).toBeGreaterThan(targetStart);
    expect(firstBearer).toBeGreaterThan(targetStart);
    expect(firstDatabaseCall).toBeGreaterThan(targetStart);
    expect(targetStep).toContain('id: target');
    expect(targetStep).toContain('HML_API_URL: ${{ vars.HML_API_URL }}');
    expect(targetStep).toContain('DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}');
    expect(targetStep).toContain('node scripts/assert-hml-database-target.js');
    expect(targetStep).not.toContain('curl ');
    expect(targetStep).not.toContain('psql ');

    const directDatabaseUrl =
      'postgresql://lead_finder_discovery_runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres';
    const validDirect = validateHmlTargets(
      'https://lead-finder-api-hml.onrender.com/',
      directDatabaseUrl,
    );
    const validPooler = validateHmlTargets(
      'https://lead-finder-api-hml.onrender.com',
      'postgresql://lead_finder_discovery_runtime.ondvzdvlwntrnieodifi:synthetic@aws-1-sa-east-1.pooler.supabase.com:6543/postgres',
    );
    const validDirectWithTlsMode = validateHmlTargets(
      'https://lead-finder-api-hml.onrender.com',
      'postgresql://lead_finder_discovery_runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co/postgres?sslmode=require',
    );
    const validApiOnly = validateHmlTargets('https://lead-finder-api-hml.onrender.com', undefined, [
      '--api-only',
    ]);

    expect(validDirect.status).toBe(0);
    expect(validPooler.status).toBe(0);
    expect(validDirectWithTlsMode.status).toBe(0);
    expect(validApiOnly.status).toBe(0);
    expect(validApiOnly.stdout.trim()).toBe('HML_API_TARGET=CONFIRMED');

    const invalidTargets = [
      validateHmlTargets('https://attacker.example', directDatabaseUrl),
      validateHmlTargets('https://lead-finder-api-hml.onrender.com/path', directDatabaseUrl),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com?target=other',
        directDatabaseUrl,
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://lead_finder_discovery_runtime:synthetic@db.otherref.supabase.co:5432/postgres',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://postgres:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://Lead_Finder_Discovery_Runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://lead_finder_discovery_runtime.otherref:synthetic@aws-1-sa-east-1.pooler.supabase.com:6543/postgres',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://lead_finder_discovery_runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?user=postgres',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://lead_finder_discovery_runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres?sslmode=require&sslmode=verify-full',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://lead_finder_discovery_runtime:synthetic@attacker.example:5432/postgres',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://lead_finder_discovery_runtime@db.ondvzdvlwntrnieodifi.supabase.co:5432/postgres',
      ),
      validateHmlTargets(
        'https://lead-finder-api-hml.onrender.com',
        'postgresql://lead_finder_discovery_runtime:synthetic@db.ondvzdvlwntrnieodifi.supabase.co:9999/postgres',
      ),
    ];

    for (const result of invalidTargets) {
      expect(result.status).not.toBe(0);
      expect(`${result.stdout}${result.stderr}`).not.toContain('synthetic');
    }
  });

  it('checks database capabilities before enqueue and preserves sanitized permission failures', () => {
    const start = workflow.indexOf(
      '- name: Validate bounded worker database identity before enqueue',
    );
    const enqueue = workflow.indexOf('- name: Enqueue one bounded Daily-6 discovery job');
    expect(start).toBeGreaterThan(0);
    const preflight = workflow.slice(start, enqueue);
    expect(preflight).toContain('default_transaction_read_only=on');
    expect(preflight).toContain('check_discovery_worker_capabilities.sql');
    expect(preflight).toContain('[ "$capabilities" != \'t\' ]');
    expect(preflight).toContain('exit 1');
    expect(workflow).toContain("worker_failure_class='DATABASE_PERMISSION_DENIED'");
  });

  it('blocks a canonical scheduler dispatch without explicit authorization before POST', () => {
    expect(gateStart).toBeGreaterThanOrEqual(0);
    expect(postStart).toBeGreaterThan(gateStart);
    expect(gate).toContain(
      'OPERATIONAL_AUTHORIZATION: ${{ vars.DAILY6_OPERATIONAL_AUTHORIZATION }}',
    );
    expect(gate).toContain(
      'OPERATIONAL_AUTH_EXPIRES_AT: ${{ vars.DAILY6_OPERATIONAL_AUTH_EXPIRES_AT }}',
    );
    expect(gate).toContain(
      'test "$OPERATIONAL_AUTHORIZATION" = \'DAILY6_NATIVE_SEND_AUTHORIZED_V1\'',
    );
    expect(gate).toContain('test "$expires_epoch" -gt "$now_epoch"');
    expect(gate).toContain('exit 1');
    expect(gate).not.toContain('/internal/daily6/run-slot');
  });

  it('keeps Supabase as the only scheduler and preserves slot deadlines', () => {
    expect(gate).toContain('DAILY6_NATIVE_SEND_AUTHORIZED_V1');
    expect(workflow).not.toContain('schedule:');
    expect(workflow).not.toContain('github.event.schedule');
    expect(workflow).not.toContain('GITHUB_EVENT_NAME' + "\" = 'schedule'");
    expect(workflow).toContain('test "$date" = "$today"');
    expect(workflow).toContain('[[ "$slot" =~ ^(09|13|16)$ ]]');
    expect(workflow).toContain('test "${GITHUB_RUN_ATTEMPT:-1}" = \'1\'');
    expect(workflow).toContain("'09:07') slot='09'; deadline_local='13:00:00'");
    expect(workflow).toContain("'13:07') slot='13'; deadline_local='15:00:00'");
    expect(workflow).toContain("'16:07') slot='16'; deadline_local='20:00:00'");
    expect(workflow).toContain('TZ=America/Sao_Paulo date -d "$date $scheduled_local" +%s');
    expect(workflow).toContain('TZ=America/Sao_Paulo date -d "$date $deadline_local" +%s');
    expect(workflow).toContain('test "$now_epoch" -le "$deadline_epoch"');
    expect(workflow).toContain('echo "deadline_epoch=$deadline_epoch"');
    expect(workflow).toContain('group: daily6-dispatcher');
    expect(workflow).not.toContain('group: daily6-dispatcher-${{');
    expect(workflow).not.toContain('MAX_SCHEDULE_LATENESS_SECONDS');
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).toContain('scheduled_at:');
    expect(workflow).toContain('correlation_id:');
    expect(workflow).toContain('dispatch_nonce:');
    expect(workflow).toContain('test "$sha" = "$EXPECTED_OPERATIONAL_SHA"');
    expect(workflow).toContain('test "$remote_sha" = "$EXPECTED_BRANCH_SHA"');
    expect(workflow).toContain('EXPECTED_HML_BRANCH_SHA: 00edee1bde1ba815ae32920ecf12732fe2a2b098');
    expect(workflow).toContain(
      'EXPECTED_OPERATIONAL_SHA: 163b6aae13d749387c6834da100b1d149b7c01b6',
    );
    expect(workflow).toContain('compare/$EXPECTED_OPERATIONAL_SHA...$EXPECTED_BRANCH_SHA');
    expect(workflow).toContain(
      '[[ "$comparison_status" == "ahead" || "$comparison_status" == "identical" ]]',
    );
    expect(workflow).toContain('Campinas');
    const runSlotStart = workflow.indexOf('- name: Run one authenticated native Daily-6 slot');
    expect(runSlotStart).toBeGreaterThanOrEqual(0);
    const runSlot = workflow.slice(runSlotStart);
    const terminalValidation = workflow.indexOf(
      '"$GITHUB_WORKSPACE/hml-worker/node_modules/.bin/tsx"',
    );
    const workerBuild = workflow.indexOf('- name: Build the bounded discovery worker');
    const passMarker = workflow.indexOf("echo 'DAILY6_API_RESULT=PASS'");
    expect(workerBuild).toBeGreaterThanOrEqual(0);
    expect(terminalValidation).toBeGreaterThan(workerBuild);
    expect(terminalValidation).toBeGreaterThanOrEqual(0);
    expect(passMarker).toBeGreaterThan(terminalValidation);
    expect(runSlot).not.toContain('or .batchStatus == "BLOCKED"');
    expect(workflow).not.toContain('backfill');
    expect(workflow).not.toContain('CATCH_UP');
  });

  it('rotates every allowlisted niche instead of repeatedly collecting only salons', () => {
    const niches = [
      'oficinas',
      'autoeletricas',
      'saloes-de-beleza',
      'barbearias',
      'clinicas',
      'consultorios',
      'restaurantes',
      'lanchonetes',
      'empresas-de-seguranca',
      'prestadores-de-servicos',
    ];
    for (const niche of niches) expect(workflow).toContain(`'${niche}'`);
    expect(workflow).toContain('echo "category=$category"');
    expect(workflow).toContain('DISCOVERY_CATEGORY: ${{ steps.slot.outputs.category }}');
    expect(workflow).toContain('--arg category "$DISCOVERY_CATEGORY"');
    expect(workflow).toContain('category: $category');
    expect(workflow).not.toContain('"category":"saloes-de-beleza"');
  });

  it('passes the resolved discovery category to the native run-slot request', () => {
    const collectStart = workflow.indexOf('- name: Enqueue one bounded Daily-6 discovery job');
    const workerStart = workflow.indexOf('- name: Run one bounded discovery and enrichment worker');
    const runSlotStart = workflow.indexOf('- name: Run one authenticated native Daily-6 slot');
    const collect = workflow.slice(collectStart, workerStart);
    const runSlot = workflow.slice(runSlotStart);

    expect(collect).toContain('DISCOVERY_CATEGORY: ${{ steps.slot.outputs.category }}');
    expect(collect).toContain('--arg category "$DISCOVERY_CATEGORY"');
    expect(runSlot).toContain('DISCOVERY_CATEGORY: ${{ steps.slot.outputs.category }}');
    expect(runSlot).toContain('--arg category "$DISCOVERY_CATEGORY"');
    expect(runSlot).toContain('category: $category');
    expect(runSlot).toContain("*) echo 'CATEGORY_NOT_ALLOWLISTED' >&2; exit 1 ;;");
    expect(runSlot).not.toContain('category: null');
    expect(runSlot.indexOf('category: $category')).toBeLessThan(
      runSlot.indexOf('-X POST "$HML_API_URL/internal/daily6/run-slot"'),
    );
  });

  it('accepts only a dedicated Supabase dispatcher on main and never trusts a caller slot', () => {
    expect(workflow).toContain('test "$GITHUB_EVENT_NAME" = \'workflow_dispatch\'');
    expect(workflow).toContain('test "$GITHUB_ACTOR" = "$SUPABASE_DISPATCH_ACTOR"');
    expect(workflow).toContain('test "$GITHUB_REF" = \'refs/heads/main\'');
    expect(workflow).toContain('test "${SUPABASE_SCHEDULER_ENABLED:-false}" = \'true\'');
    expect(workflow).toContain('test "${GITHUB_SCHEDULE_ENABLED:-true}" != \'true\'');
    expect(workflow).toContain('INPUT_SCHEDULED_AT: ${{ inputs.scheduled_at }}');
    expect(workflow).toContain('INPUT_CORRELATION_ID: ${{ inputs.correlation_id }}');
    expect(workflow).toContain('INPUT_DISPATCH_NONCE: ${{ inputs.dispatch_nonce }}');
    expect(workflow).toContain('TZ=America/Sao_Paulo date -d "@$scheduled_epoch" +%H:%M');
    expect(workflow).not.toContain('INPUT_SLOT');
    expect(workflow).not.toContain('inputs.slot');
    expect(workflow).not.toContain('inputs.request_identity');
  });

  it('derives the Campinas date from the canonical timestamp and rejects a cross-day dispatch', () => {
    const timestampParse = workflow.indexOf(
      'scheduled_epoch="$(date -u -d "$INPUT_SCHEDULED_AT" +%s)"',
    );
    const canonicalDate = workflow.indexOf(
      'date="$(TZ=America/Sao_Paulo date -d "@$scheduled_epoch" +%F)"',
    );
    const sameDayGate = workflow.indexOf('test "$date" = "$today"');

    expect(timestampParse).toBeGreaterThanOrEqual(0);
    expect(canonicalDate).toBeGreaterThan(timestampParse);
    expect(sameDayGate).toBeGreaterThan(canonicalDate);
    expect(workflow).not.toContain('date="$today"');
  });

  it('atomically claims and terminalizes a Supabase dispatch around all commercial side effects', () => {
    const claimStart = workflow.indexOf('- name: Claim one Supabase scheduler dispatch');
    const databaseValidationStart = workflow.indexOf(
      '- name: Validate bounded worker database identity before enqueue',
    );
    const enqueueStart = workflow.indexOf('- name: Enqueue one bounded Daily-6 discovery job');
    const finalizeStart = workflow.indexOf('- name: Finalize Supabase scheduler dispatch');
    expect(claimStart).toBeGreaterThanOrEqual(0);
    expect(claimStart).toBeGreaterThan(databaseValidationStart);
    expect(enqueueStart).toBeGreaterThan(claimStart);
    expect(finalizeStart).toBeGreaterThan(enqueueStart);
    expect(workflow).toContain('claim_daily6_scheduler_dispatch');
    expect(workflow).toContain('test "$claim_result" = \'t\'');
    const claim = step('Claim one Supabase scheduler dispatch');
    expect(claim).toContain('test "$expires_epoch" -gt "$now_epoch"');
    expect(claim).toContain('test "$now_epoch" -le "$SLOT_DEADLINE_EPOCH"');
    expect(claim).toContain("-Atq <<'SQL'");
    expect(claim).toContain(":'request_identity'");
    expect(claim).toContain(":'dispatch_nonce'::uuid");
    expect(claim).toContain(');\n          SQL');
    expect(claim).not.toContain('-Atqc');
    expect(claim.indexOf('test "$expires_epoch" -gt "$now_epoch"')).toBeLessThan(
      claim.indexOf('claim_daily6_scheduler_dispatch'),
    );
    expect(claim).not.toContain('/collect');
    expect(workflow).toContain('finalize_daily6_scheduler_dispatch');
    expect(workflow).toContain('finalize_result="$(psql');
    expect(workflow).toContain('test "$finalize_result" = \'t\'');
    expect(workflow).toContain("terminal_status='WORKFLOW_FAILED'");
    expect(step('Validate bounded worker database identity before enqueue')).toContain(
      'id: database_identity',
    );
    expect(step('Finalize Supabase scheduler dispatch')).toContain(
      "steps.database_identity.outcome == 'success'",
    );
  });

  it('keeps finalization closed until trusted dispatch, target, and database identity gates pass', () => {
    const envelopeStart = workflow.indexOf('- name: Validate Supabase scheduler dispatch envelope');
    const checkoutStart = workflow.indexOf('- name: Checkout default branch control plane');
    const slotStart = workflow.indexOf('- name: Resolve current Campinas slot without catch-up');
    const finalizeStart = workflow.indexOf('- name: Finalize Supabase scheduler dispatch');
    const envelope = step('Validate Supabase scheduler dispatch envelope');
    const finalizer = step('Finalize Supabase scheduler dispatch');

    expect(envelopeStart).toBeGreaterThanOrEqual(0);
    expect(checkoutStart).toBeGreaterThan(envelopeStart);
    expect(slotStart).toBeGreaterThan(checkoutStart);
    expect(envelope).toContain('test "$GITHUB_ACTOR" = "$SUPABASE_DISPATCH_ACTOR"');
    expect(envelope).toContain('test "$GITHUB_REF" = \'refs/heads/main\'');
    expect(envelope).toContain('echo "dispatch_nonce=$INPUT_DISPATCH_NONCE" >> "$GITHUB_OUTPUT"');
    const requiredFinalizerGates = [
      ['trusted dispatch envelope', "steps.dispatch.outcome == 'success'"],
      ['HML target validation', "steps.target.outcome == 'success'"],
      ['database identity and capabilities', "steps.database_identity.outcome == 'success'"],
    ] as const;

    for (const [gateName, gateExpression] of requiredFinalizerGates) {
      expect(finalizer, `finalizer must remain gated on ${gateName}`).toContain(gateExpression);
    }
    expect(finalizer).toContain('DISPATCH_NONCE: ${{ steps.dispatch.outputs.dispatch_nonce }}');
    expect(finalizer).not.toContain('steps.slot.outputs.dispatch_nonce');
    expect(finalizer).toContain('if: always()');
    expect(finalizeStart).toBeGreaterThan(slotStart);
  });

  it('does not log authorization or provider credentials', () => {
    expect(gate).not.toContain('echo "$OPERATIONAL_AUTHORIZATION"');
    expect(gate).not.toContain('echo "$OPERATIONAL_AUTH_EXPIRES_AT"');
    expect(workflow).not.toContain('set -x');
    expect(workflow).not.toContain('echo "$HML_DAILY6_TOKEN"');
  });

  it('rechecks the slot deadline immediately before discovery and send POSTs', () => {
    const collectStart = workflow.indexOf('- name: Enqueue one bounded Daily-6 discovery job');
    const workerStart = workflow.indexOf('- name: Run one bounded discovery and enrichment worker');
    const runSlotStart = workflow.indexOf('- name: Run one authenticated native Daily-6 slot');
    const collect = workflow.slice(collectStart, workerStart);
    const runSlot = workflow.slice(runSlotStart);

    expect(collect).toContain('SLOT_DEADLINE_EPOCH: ${{ steps.slot.outputs.deadline_epoch }}');
    expect(collect).toContain('test "$(date -u +%s)" -le "$SLOT_DEADLINE_EPOCH"');
    expect(collect.indexOf('test "$(date -u +%s)" -le "$SLOT_DEADLINE_EPOCH"')).toBeLessThan(
      collect.indexOf('-X POST "$HML_API_URL/collect"'),
    );
    expect(runSlot).toContain('SLOT_DEADLINE_EPOCH: ${{ steps.slot.outputs.deadline_epoch }}');
    expect(runSlot).toContain('test "$(date -u +%s)" -le "$SLOT_DEADLINE_EPOCH"');
    expect(runSlot.indexOf('test "$(date -u +%s)" -le "$SLOT_DEADLINE_EPOCH"')).toBeLessThan(
      runSlot.indexOf('-X POST "$HML_API_URL/internal/daily6/run-slot"'),
    );
  });

  it('reports fixed-class run-slot HTTP failures without parsing response bodies', () => {
    const runSlotStart = workflow.indexOf('- name: Run one authenticated native Daily-6 slot');
    expect(runSlotStart).toBeGreaterThanOrEqual(0);
    const runSlot = workflow.slice(runSlotStart);
    const errorCheck = runSlot.indexOf('if [ "$http_status" != \'200\' ]');
    const errorClassify = runSlot.indexOf('case "$http_status" in', errorCheck);
    const errorExit = runSlot.indexOf('exit 1', errorClassify);
    const errorBranch = runSlot.slice(errorCheck, errorExit);

    expect(runSlot).toContain('--output "$response_file"');
    expect(runSlot).toContain("--write-out '%{http_code}'");
    expect(runSlot).toContain('DAILY6_RUN_SLOT_FAILURE_CLASS=NETWORK_OR_TIMEOUT');
    expect(runSlot).toContain('DAILY6_RUN_SLOT_ERROR_CLASS=$error_class');
    expect(errorBranch).toContain('400) error_class=REQUEST_REJECTED');
    expect(errorBranch).toContain('401|403) error_class=AUTH_REJECTED');
    expect(errorBranch).toContain('5[0-9][0-9]) error_class=SERVER_ERROR');
    expect(errorBranch).toContain('*) error_class=NON_200_RESPONSE');
    expect(errorBranch).not.toContain('response_file');
    expect(errorBranch).not.toContain('jq');
    expect(runSlot).not.toContain('DAILY6_RUN_SLOT_ERROR=$error_summary');
    expect(runSlot).not.toContain('--fail-with-body');
  });

  it('logs only allowlisted aggregate fields after terminal-result validation', () => {
    const runSlotStart = workflow.indexOf('- name: Run one authenticated native Daily-6 slot');
    const runSlot = workflow.slice(runSlotStart);
    const validation = runSlot.indexOf('scripts/daily6-terminal-result.ts');
    const summary = runSlot.indexOf('DAILY6_REPORT=');
    const success = runSlot.indexOf("echo 'DAILY6_API_RESULT=PASS'");

    expect(validation).toBeGreaterThanOrEqual(0);
    expect(summary).toBeGreaterThan(validation);
    expect(success).toBeGreaterThan(summary);
    expect(runSlot).toContain('autoApproved,targetReached,ready,providerCalls,sent,delivered');
    expect(runSlot).toContain('ambiguous,replayed,stopReason,batchStatus,batchTerminalReason');
    expect(runSlot).not.toContain('rejectionReasons');
    expect(runSlot).not.toContain('echo "$response"');
    expect(runSlot).not.toContain('cat "$response_file"');
  });

  it('proves the loaded runtime contract once before checking identity or enqueueing', () => {
    const readinessStart = workflow.indexOf('- name: Verify HML readiness');
    const preflightStart = workflow.indexOf('- name: Verify loaded Daily-6 runtime contract');
    const discoveryPreflightStart = workflow.indexOf(
      '- name: Verify dedicated discovery authentication',
    );
    const identityStart = workflow.indexOf('- name: Verify fresh Daily-6 identity');
    const enqueueStart = workflow.indexOf('- name: Enqueue one bounded Daily-6 discovery job');
    const preflight = workflow.slice(preflightStart, discoveryPreflightStart);
    const discoveryPreflight = workflow.slice(discoveryPreflightStart, identityStart);

    expect(readinessStart).toBeGreaterThanOrEqual(0);
    expect(preflightStart).toBeGreaterThan(readinessStart);
    expect(discoveryPreflightStart).toBeGreaterThan(preflightStart);
    expect(identityStart).toBeGreaterThan(discoveryPreflightStart);
    expect(enqueueStart).toBeGreaterThan(identityStart);
    expect(preflight).toContain('/internal/daily6/runtime-preflight');
    expect(preflight).toContain('--get');
    expect(preflight).toContain('--max-time 30');
    expect(preflight).toContain('expectedOperationalSha=$EXPECTED_SHA');
    expect(preflight).toContain('Authorization: Bearer $HML_DAILY6_TOKEN');
    expect(preflight).toContain('.runtimeConfigured == true');
    expect(preflight).toContain('.operationalShaMatch == true');
    expect(preflight).toContain('.daily6RuntimeReady == true');
    expect(preflight.match(/curl /g)).toHaveLength(1);
    expect(preflight).not.toContain('/collect');
    expect(preflight).not.toContain('/internal/daily6/run-slot');
    expect(preflight).not.toContain('--fail-with-body');
    expect(preflight).not.toContain('cat "$response_file"');
    expect(preflight).toContain('or $response.errorClass == "RUNTIME_NOT_READY"');
    expect(preflight).toContain('or $response.errorClass == "DISCOVERY_AUTH_NOT_READY"');
    expect(preflight).toContain('or $response.errorClass == "DISCOVERY_AUTH_EXPIRED"');
    expect(preflight).toContain('else "INVALID_RESPONSE"');

    expect(discoveryPreflight).toContain('/internal/discovery/preflight');
    expect(discoveryPreflight).toContain('--get');
    expect(discoveryPreflight).toContain('--max-time 30');
    expect(discoveryPreflight).toContain('Authorization: Bearer $HML_COLLECTION_TOKEN');
    expect(discoveryPreflight).toContain("401) failure_class='AUTH_INVALID_OR_EXPIRED'");
    expect(discoveryPreflight).toContain("403) failure_class='PERMISSION_OR_SOURCE_DENIED'");
    expect(discoveryPreflight).toContain('.discoveryAuth == "PASS"');
    expect(discoveryPreflight).toContain('.collectionPermission == "PASS"');
    expect(discoveryPreflight.match(/curl /g)).toHaveLength(1);
    expect(discoveryPreflight).not.toContain('/collect');
    expect(discoveryPreflight).not.toContain('/internal/daily6/run-slot');
    expect(discoveryPreflight).not.toContain('--fail-with-body');
    expect(discoveryPreflight).not.toContain('cat "$response_file"');
  });

  it('requires the versioned A2 contract and admits the nonce before collection', () => {
    const runtimeStart = workflow.indexOf('- name: Verify loaded Daily-6 runtime contract');
    const discoveryPreflightStart = workflow.indexOf(
      '- name: Verify dedicated discovery authentication',
    );
    const claimStart = workflow.indexOf('- name: Claim one Supabase scheduler dispatch');
    const beginStart = workflow.indexOf('- name: Begin Daily-6 execution before discovery');
    const collectStart = workflow.indexOf('- name: Enqueue one bounded Daily-6 discovery job');
    const workerStart = workflow.indexOf('- name: Run one bounded discovery and enrichment worker');
    const runSlotStart = workflow.indexOf('- name: Run one authenticated native Daily-6 slot');
    const abortStart = workflow.indexOf(
      '- name: Abort only a database-proven pre-collection execution after failure',
    );
    const finalizerStart = workflow.indexOf('- name: Finalize Supabase scheduler dispatch');
    const runtimePreflight = workflow.slice(runtimeStart, discoveryPreflightStart);
    const begin = workflow.slice(beginStart, collectStart);
    const runSlot = workflow.slice(runSlotStart, abortStart);
    const abort = workflow.slice(abortStart, finalizerStart);

    expect(runtimeStart).toBeGreaterThanOrEqual(0);
    expect(claimStart).toBeGreaterThan(runtimeStart);
    expect(beginStart).toBeGreaterThan(claimStart);
    expect(collectStart).toBeGreaterThan(beginStart);
    expect(workerStart).toBeGreaterThan(collectStart);
    expect(runSlotStart).toBeGreaterThan(workerStart);
    expect(abortStart).toBeGreaterThan(runSlotStart);
    expect(finalizerStart).toBeGreaterThan(abortStart);

    expect(runtimePreflight).toContain('requiredExecutionContract=daily6-execution-authority-v1');
    expect(runtimePreflight).toContain(
      '.executionContractVersion == "daily6-execution-authority-v1"',
    );
    expect(runtimePreflight).toContain('length == 1');
    expect(runtimePreflight).toContain('jq -s -e');
    expect(runtimePreflight).toContain(
      'DAILY6_RUNTIME_PREFLIGHT_FAILURE_CLASS=EXECUTION_CONTRACT_NOT_READY',
    );

    expect(begin).toContain('/internal/daily6/begin-execution');
    expect(begin).toContain("if: github.event_name == 'workflow_dispatch'");
    expect(begin).toContain('HML_DAILY6_TOKEN: ${{ secrets.HML_DAILY6_TOKEN }}');
    expect(begin).toContain('DISPATCH_NONCE: ${{ steps.slot.outputs.dispatch_nonce }}');
    expect(begin).toContain('REQUEST_IDENTITY: ${{ steps.discovery.outputs.request_identity }}');
    expect(begin).toContain(
      '{dispatchNonce: $dispatchNonce, requestIdentity: $requestIdentity, expectedOperationalSha: $expectedOperationalSha}',
    );
    expect(begin).toContain('.admitted == true');
    expect(begin).toContain('jq -s -e');
    expect(begin).toContain('length == 1');
    expect(begin).toContain('DAILY6_EXECUTION_BEGIN_FAILURE_CLASS=NETWORK_OR_TIMEOUT');
    expect(begin).toContain('DAILY6_EXECUTION_BEGIN_FAILURE_CLASS=$response_class');
    expect(begin).toContain(
      'if $response.code == "DAILY6_EXECUTION_BEGIN_DENIED" then "ADMISSION_DENIED"',
    );
    expect(begin).toContain('echo \'request_attempted=true\' >> "$GITHUB_OUTPUT"');
    expect(begin.indexOf("echo 'request_attempted=true'")).toBeLessThan(begin.indexOf('if ! curl'));
    expect(begin).not.toContain('error_summary="$(jq -c');
    expect(begin.match(/curl /g)).toHaveLength(1);
    expect(begin).not.toContain('--retry');
    expect(begin).not.toContain('--fail-with-body');
    expect(begin).not.toContain('cat "$response_file"');

    expect(runSlot).toContain('--arg dispatchNonce "$DISPATCH_NONCE"');
    expect(runSlot).toContain('dispatchNonce: $dispatchNonce');
    expect(runSlot).toContain('/internal/daily6/run-slot');

    expect(abort).toContain('if: always()');
    expect(abort).toContain("steps.begin_execution.outputs.request_attempted == 'true'");
    expect(abort).toContain("steps.enqueue_collection.outcome != 'success'");
    expect(abort).toContain("job.status != 'success'");
    expect(abort).toContain('/internal/daily6/abort-before-collection');
    expect(abort).toContain('HML_DAILY6_TOKEN: ${{ secrets.HML_DAILY6_TOKEN }}');
    expect(abort).toContain('.aborted == true');
    expect(abort).toContain('jq -s -e');
    expect(abort).toContain('length == 1');
    expect(abort).toContain('DAILY6_PRECOLLECTION_ABORT_FAILURE_CLASS=NETWORK_OR_TIMEOUT');
    expect(abort).toContain('DAILY6_PRECOLLECTION_ABORT_FAILURE_CLASS=$response_class');
    expect(abort).toContain(
      'if $response.code == "DAILY6_PRECOLLECTION_ABORT_DENIED" then "SIDE_EFFECTS_NOT_EXCLUDED"',
    );
    expect(abort).not.toContain('error_summary="$(jq -c');
    expect(abort.match(/curl /g)).toHaveLength(1);
    expect(abort).not.toContain('--retry');
    expect(abort).not.toContain('--fail-with-body');
    expect(abort).not.toContain('cat "$response_file"');
  });
});

describe('Daily-6 hosted runtime preflight workflow', () => {
  it('validates the exact HML API origin before exposing the Daily-6 bearer', async () => {
    const hosted = await readFile(
      new URL('../../../.github/workflows/daily6-runtime-preflight.yml', import.meta.url),
      'utf8',
    );
    const checkoutStart = hosted.indexOf('- uses: actions/checkout@v4');
    const targetStart = hosted.indexOf(
      '- name: Validate HML API target before authenticated request',
    );
    const requestStart = hosted.indexOf(
      '- name: Execute exactly one authenticated read-only request',
    );
    const targetStep = hosted.slice(targetStart, requestStart);

    expect(checkoutStart).toBeGreaterThanOrEqual(0);
    expect(targetStart).toBeGreaterThan(checkoutStart);
    expect(requestStart).toBeGreaterThan(targetStart);
    expect(hosted).toContain("if: github.ref == 'refs/heads/main'");
    expect(hosted).toContain('node-version: 22');
    expect(targetStep).toContain('node scripts/assert-hml-database-target.js --api-only');
    expect(targetStep).not.toContain('secrets.');
    expect(targetStep).not.toContain('HML_DAILY6_TOKEN');
  });

  it('is manual-only, read-only, single-request and output-sanitized', async () => {
    const hosted = await readFile(
      new URL('../../../.github/workflows/daily6-runtime-preflight.yml', import.meta.url),
      'utf8',
    );

    expect(hosted).toContain('workflow_dispatch:');
    expect(hosted).not.toContain('schedule:');
    expect(hosted).not.toContain('push:');
    expect(hosted).not.toContain('pull_request:');
    expect(hosted).toContain('contents: read');
    expect(hosted).toContain('EXPECTED_OPERATIONAL_SHA: 163b6aae13d749387c6834da100b1d149b7c01b6');
    expect(hosted).toContain('/internal/daily6/runtime-preflight');
    expect(hosted.match(/curl /g)).toHaveLength(1);
    expect(hosted).toContain('--get');
    expect(hosted).toContain('Cache-Control');
    expect(hosted).not.toContain('/collect');
    expect(hosted).not.toContain('/internal/daily6/run-slot');
    expect(hosted).not.toContain('provider');
    expect(hosted).not.toContain('gmail');
    expect(hosted).not.toContain('artifact');
    expect(hosted).not.toContain('set -x');
    expect(hosted).not.toContain('cat "$response_file"');
    expect(hosted).toContain('or .errorClass == "DISCOVERY_AUTH_NOT_READY"');
    expect(hosted).toContain('or .errorClass == "DISCOVERY_AUTH_EXPIRED"');
    expect(hosted).toContain('else "INVALID_RESPONSE"');
  });
});

describe('Daily-6 hosted discovery authentication preflight workflow', () => {
  it('validates exact HML API and database targets before database or bearer access', async () => {
    const hosted = await readFile(
      new URL('../../../.github/workflows/daily6-discovery-preflight.yml', import.meta.url),
      'utf8',
    );
    const checkoutStart = hosted.indexOf('- uses: actions/checkout@v4');
    const targetStart = hosted.indexOf(
      '- name: Validate HML API and database targets before authenticated calls',
    );
    const databaseStart = hosted.indexOf(
      '- name: Verify worker database capabilities without enqueue',
    );
    const requestStart = hosted.indexOf(
      '- name: Execute exactly one authenticated read-only request',
    );
    const targetStep = hosted.slice(targetStart, databaseStart);

    expect(checkoutStart).toBeGreaterThanOrEqual(0);
    expect(targetStart).toBeGreaterThan(checkoutStart);
    expect(databaseStart).toBeGreaterThan(targetStart);
    expect(requestStart).toBeGreaterThan(databaseStart);
    expect(hosted).toContain("if: github.ref == 'refs/heads/main'");
    expect(hosted).toContain('node-version: 22');
    expect(targetStep).toContain('DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}');
    expect(targetStep).toContain('node scripts/assert-hml-database-target.js');
    expect(targetStep).not.toContain('HML_COLLECTION_TOKEN');
    expect(hosted).toContain('PGSSLMODE: require');
  });

  it('checks actual worker credentials with a bounded read-only SQL query before HTTP', async () => {
    const hosted = await readFile(
      new URL('../../../.github/workflows/daily6-discovery-preflight.yml', import.meta.url),
      'utf8',
    );
    const databaseStep = hosted.indexOf(
      '- name: Verify worker database capabilities without enqueue',
    );
    expect(databaseStep).toBeGreaterThan(0);
    expect(databaseStep).toBeLessThan(hosted.indexOf('- name: Execute exactly one authenticated'));
    expect(hosted).toContain('DATABASE_URL: ${{ secrets.HML_DATABASE_URL }}');
    expect(hosted).toContain('default_transaction_read_only=on');
    expect(hosted).toContain('statement_timeout=15000');
    expect(hosted).toContain("PGCONNECT_TIMEOUT: '10'");
    expect(hosted).toContain('check_discovery_worker_capabilities.sql');
    expect(hosted).toContain('2>/dev/null');
    expect(hosted).toContain('[ "$capabilities" != \'t\' ]');
    expect(hosted).not.toContain('echo "$DATABASE_URL"');
  });
  it('is manual-only, read-only, single-request and output-sanitized', async () => {
    const hosted = await readFile(
      new URL('../../../.github/workflows/daily6-discovery-preflight.yml', import.meta.url),
      'utf8',
    );

    expect(hosted).toContain('workflow_dispatch:');
    expect(hosted).not.toContain('schedule:');
    expect(hosted).not.toContain('push:');
    expect(hosted).not.toContain('pull_request:');
    expect(hosted).toContain('contents: read');
    expect(hosted).toContain('/internal/discovery/preflight');
    expect(hosted.match(/curl /g)).toHaveLength(1);
    expect(hosted).toContain('--get');
    expect(hosted).toContain('Authorization: Bearer $HML_COLLECTION_TOKEN');
    expect(hosted).not.toContain('/collect');
    expect(hosted).not.toContain('/internal/daily6/run-slot');
    expect(hosted).not.toContain('provider');
    expect(hosted).not.toContain('gmail');
    expect(hosted).not.toContain('artifact');
    expect(hosted).not.toContain('set -x');
    expect(hosted).not.toContain('cat "$response_file"');
    expect(hosted).toContain("401) error_class='AUTH_INVALID_OR_EXPIRED'");
    expect(hosted).toContain('STATUS=DISCOVERY_AUTH_PREFLIGHT_PASS');
  });
});
