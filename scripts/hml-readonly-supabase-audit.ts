import postgres from 'postgres';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const expectedProjectRef = 'ondvzdvlwntrnieodifi';
const diagnosticMigration = '0075_collection_source_failure_diagnostics';
const diagnosticColumns = [
  'failure_provider',
  'failure_stage',
  'failure_reason',
  'failure_http_status',
  'failure_retryable',
];
const expectedDiagnosticColumnTypes: Readonly<Record<string, string>> = {
  failure_provider: 'text',
  failure_stage: 'text',
  failure_reason: 'text',
  failure_http_status: 'integer',
  failure_retryable: 'boolean',
};
const expectedFailureValues: Readonly<Record<string, readonly string[]>> = {
  collection_jobs_failure_provider_check: [
    'OVERPASS',
    'TAVILY',
    'CNPJ_WS',
    'ENRICHMENT_HTTP',
    'UNKNOWN',
  ],
  collection_jobs_failure_stage_check: [
    'COLLECTION_REQUEST',
    'COLLECTION_RESPONSE',
    'SEARCH_REQUEST',
    'SEARCH_RESPONSE',
    'REGISTRY_REQUEST',
    'REGISTRY_RESPONSE',
    'ENRICHMENT_REQUEST',
    'ENRICHMENT_RESPONSE',
    'UNKNOWN',
  ],
  collection_jobs_failure_reason_check: [
    'HTTP_STATUS_UNEXPECTED',
    'INVALID_JSON',
    'SCHEMA_MISMATCH',
    'REQUIRED_FIELD_MISSING',
    'CNPJ_MISMATCH',
    'EMPTY_RESULT',
    'TIMEOUT',
    'NETWORK_ERROR',
    'RATE_LIMITED',
    'UNKNOWN',
  ],
};
const allowedCollectionJobUpdateColumns = [
  'status',
  'error',
  'lease_token',
  'lease_expires_at',
  'attempt_count',
  'updated_at',
  ...diagnosticColumns,
];
const allowedFailureConstraints = [
  'collection_jobs_failure_provider_check',
  'collection_jobs_failure_stage_check',
  'collection_jobs_failure_reason_check',
  'collection_jobs_failure_http_status_check',
  'collection_jobs_failure_diagnostic_complete_check',
];
const expectedCollectionJobsPolicies = {
  lead_finder_discovery_runtime_collection_jobs_select: {
    permissive: 'PERMISSIVE',
    command: 'SELECT',
    using: 'true',
    check: null,
  },
  lead_finder_discovery_runtime_collection_jobs_insert: {
    permissive: 'PERMISSIVE',
    command: 'INSERT',
    using: null,
    check: 'true',
  },
  lead_finder_discovery_runtime_collection_jobs_update: {
    permissive: 'PERMISSIVE',
    command: 'UPDATE',
    using: 'true',
    check: 'true',
  },
} as const;
const enumConstraintColumns: Readonly<Record<string, string>> = {
  collection_jobs_failure_provider_check: 'failure_provider',
  collection_jobs_failure_stage_check: 'failure_stage',
  collection_jobs_failure_reason_check: 'failure_reason',
};

type LocalMigrationRow = Readonly<{ version: string }>;
type SupabaseMigrationRow = Readonly<{ version: string; name: string }>;
type DatabaseSessionGuard = Readonly<{
  read_only: boolean;
  tls: boolean;
  discovery_runtime_user: boolean;
  expected_database: boolean;
}>;
type CollectionJobsPolicy = Readonly<{
  policyname: string;
  permissive: 'PERMISSIVE' | 'RESTRICTIVE';
  command: string;
  roles: readonly string[];
  using_expression: string | null;
  check_expression: string | null;
}>;
type CollectionJobsRuntimePrivileges = Readonly<{
  can_use_public_schema: boolean;
  can_select: boolean;
  can_insert: boolean;
  table_wide_update: boolean;
  can_delete: boolean;
  can_truncate: boolean;
  can_reference: boolean;
  can_reference_any_column: boolean;
  can_trigger: boolean;
}>;
type RuntimeRoleAttributes = Readonly<{
  can_login: boolean;
  is_superuser: boolean;
  can_create_db: boolean;
  can_create_role: boolean;
  can_replicate: boolean;
  bypasses_rls: boolean;
  inherits_privileges: boolean;
}>;
type RuntimeRoleMembership = Readonly<{
  has_role_membership: boolean;
  non_superuser_member_of_runtime_role: boolean;
}>;
export type HmlTargetFailureReason =
  | 'INVALID_URL'
  | 'UNSUPPORTED_PROTOCOL'
  | 'URL_FRAGMENT_PRESENT'
  | 'UNSUPPORTED_URL_QUERY_OPTIONS'
  | 'DUPLICATE_SSLMODE'
  | 'UNSAFE_SSLMODE'
  | 'UNEXPECTED_PORT'
  | 'UNEXPECTED_DATABASE'
  | 'PROJECT_REFERENCE_MISMATCH'
  | 'HOST_NOT_ALLOWED'
  | 'PRINCIPAL_MISMATCH';
type HmlProjectTargetResult =
  Readonly<{ status: 'PASS' }> | Readonly<{ status: 'FAIL'; reason: HmlTargetFailureReason }>;
type SqlClient = ReturnType<typeof postgres>;
type ReservedSqlClient = Awaited<ReturnType<SqlClient['reserve']>>;

function normalizeMigrationName(value: unknown): string {
  return String(value)
    .trim()
    .replace(/\.sql$/i, '');
}

export function classifyExpectedHmlProject(
  connectionString: string,
  projectRef = expectedProjectRef,
): HmlProjectTargetResult {
  try {
    const url = new URL(connectionString);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
      return { status: 'FAIL', reason: 'UNSUPPORTED_PROTOCOL' };
    }
    // Allow only the conventional SSL mode hint in the URL. `collectAudit`
    // passes `ssl: 'verify-full'` directly to postgres-js, and explicit client
    // options take precedence over URL query options. Reject every other
    // parameter (including duplicates) so the URL cannot redirect the host,
    // principal, database, or session behavior that this guard validates.
    const queryEntries = [...url.searchParams.entries()];
    const sslModes = url.searchParams.getAll('sslmode');
    if (url.hash) return { status: 'FAIL', reason: 'URL_FRAGMENT_PRESENT' };
    if (queryEntries.some(([key]) => key !== 'sslmode')) {
      return { status: 'FAIL', reason: 'UNSUPPORTED_URL_QUERY_OPTIONS' };
    }
    if (sslModes.length > 1) return { status: 'FAIL', reason: 'DUPLICATE_SSLMODE' };
    if (sslModes.length === 1 && !['require', 'verify-full'].includes(sslModes[0] ?? '')) {
      return { status: 'FAIL', reason: 'UNSAFE_SSLMODE' };
    }

    const host = url.hostname.toLowerCase();
    const user = decodeURIComponent(url.username).toLowerCase();
    const ref = projectRef.toLowerCase();
    const runtimeRole = 'lead_finder_discovery_runtime';
    const directRuntimeUser = user === runtimeRole;
    const poolerRuntimeUser = user === `${runtimeRole}.${ref}`;
    const directHost = host === `db.${ref}.supabase.co`;
    const poolerHost = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host);
    const allowedPort = ['', '5432', '6543'].includes(url.port);
    const expectedDatabase = decodeURIComponent(url.pathname) === '/postgres';

    if (!allowedPort) return { status: 'FAIL', reason: 'UNEXPECTED_PORT' };
    if (!expectedDatabase) return { status: 'FAIL', reason: 'UNEXPECTED_DATABASE' };
    if (directHost) {
      return directRuntimeUser
        ? { status: 'PASS' }
        : { status: 'FAIL', reason: 'PRINCIPAL_MISMATCH' };
    }
    if (poolerHost) {
      if (poolerRuntimeUser) return { status: 'PASS' };
      if (user.startsWith(`${runtimeRole}.`)) {
        return { status: 'FAIL', reason: 'PROJECT_REFERENCE_MISMATCH' };
      }
      return { status: 'FAIL', reason: 'PRINCIPAL_MISMATCH' };
    }
    if (/^db\.[a-z0-9-]+\.supabase\.co$/.test(host)) {
      return { status: 'FAIL', reason: 'PROJECT_REFERENCE_MISMATCH' };
    }
    return { status: 'FAIL', reason: 'HOST_NOT_ALLOWED' };
  } catch {
    return { status: 'FAIL', reason: 'INVALID_URL' };
  }
}

export function matchesExpectedHmlProject(
  connectionString: string,
  projectRef = expectedProjectRef,
): boolean {
  return classifyExpectedHmlProject(connectionString, projectRef).status === 'PASS';
}

export function summarizeMigrationRegistries(
  localRows: readonly LocalMigrationRow[],
  supabaseRows: readonly SupabaseMigrationRow[],
  localPresent: boolean,
  supabasePresent: boolean,
) {
  const localNames = new Set(localRows.map((row) => normalizeMigrationName(row.version)));
  const supabaseVersions = new Map();
  const namesByVersion = new Map();
  const supabaseMappings = new Set();
  let sameNameDifferentVersion = 0;
  let sameVersionDifferentName = 0;
  let duplicateSupabaseRows = 0;

  for (const row of supabaseRows) {
    const name = normalizeMigrationName(row.name);
    const version = String(row.version).trim();
    const priorVersion = supabaseVersions.get(name);
    const priorName = namesByVersion.get(version);
    const mapping = `${version}\u0000${name}`;

    if (priorVersion !== undefined) {
      if (priorVersion !== version) sameNameDifferentVersion += 1;
      else if (supabaseMappings.has(mapping)) duplicateSupabaseRows += 1;
    }
    if (priorName !== undefined && priorName !== name) sameVersionDifferentName += 1;

    supabaseVersions.set(name, version);
    namesByVersion.set(version, name);
    supabaseMappings.add(mapping);
  }

  const supabaseNames = new Set(supabaseVersions.keys());
  const localOnlyCount = [...localNames].filter((name) => !supabaseNames.has(name)).length;
  const supabaseOnlyCount = [...supabaseNames].filter((name) => !localNames.has(name)).length;
  const exactNameParity =
    localPresent &&
    supabasePresent &&
    localOnlyCount === 0 &&
    supabaseOnlyCount === 0 &&
    localRows.length === localNames.size &&
    duplicateSupabaseRows === 0 &&
    sameNameDifferentVersion === 0 &&
    sameVersionDifferentName === 0;

  const localApplied = localNames.has(diagnosticMigration);
  const supabaseApplied = supabaseNames.has(diagnosticMigration);
  const migrationSource =
    localApplied && supabaseApplied
      ? 'BOTH'
      : localApplied
        ? 'LOCAL'
        : supabaseApplied
          ? 'SUPABASE'
          : 'PENDING';

  return {
    localRegistryPresent: localPresent,
    localMigrationCount: localNames.size,
    localDuplicateRows: localRows.length - localNames.size,
    supabaseRegistryPresent: supabasePresent,
    supabaseMigrationCount: supabaseNames.size,
    supabaseDuplicateRows: duplicateSupabaseRows,
    localOnlyCount,
    supabaseOnlyCount,
    exactNameParity,
    sameNameDifferentVersion,
    sameVersionDifferentName,
    migration0075Source: migrationSource,
  };
}

function canonicalizeConstraintDefinition(value: unknown): string {
  return String(value)
    .toLowerCase()
    .replace(/::text/g, '')
    .replace(/[\s()]/g, '');
}

export function diagnosticConstraintDefinitionMatches(name: string, definition: unknown): boolean {
  const normalized = canonicalizeConstraintDefinition(definition);
  const enumColumn = enumConstraintColumns[name];

  if (enumColumn) {
    const values = expectedFailureValues[name];
    if (!values) return false;
    const expectedValues = values.map((value) => `'${value.toLowerCase()}'`).join(',');
    return [
      `check${enumColumn}isnullor${enumColumn}=anyarray[${expectedValues}]`,
      `check${enumColumn}isnullor${enumColumn}in${expectedValues}`,
    ].includes(normalized);
  }

  if (name === 'collection_jobs_failure_http_status_check') {
    return [
      'checkfailure_http_statusisnullorfailure_http_status>=100andfailure_http_status<=599',
      'checkfailure_http_statusisnullorfailure_http_statusbetween100and599',
    ].includes(normalized);
  }

  if (name === 'collection_jobs_failure_diagnostic_complete_check') {
    const nullableColumns = [
      'failure_provider',
      'failure_stage',
      'failure_reason',
      'failure_http_status',
      'failure_retryable',
    ];
    const allNull = nullableColumns.map((column) => `${column}isnull`).join('and');
    const required = nullableColumns.filter((column) => column !== 'failure_http_status');
    const allRequired = required.map((column) => `${column}isnotnull`).join('and');
    return normalized === `check${allNull}or${allRequired}`;
  }

  return false;
}

export function evaluateDatabaseContract(checks: readonly boolean[]): 'PASS' | 'NOT_PROVEN' {
  return checks.length > 0 && checks.every(Boolean) ? 'PASS' : 'NOT_PROVEN';
}

export function isSafeDatabaseSession(guard: DatabaseSessionGuard | undefined): boolean {
  return Boolean(
    guard?.read_only && guard.tls && guard.discovery_runtime_user && guard.expected_database,
  );
}

export function runtimeRoleAttributesMatchContract(
  role: RuntimeRoleAttributes | undefined,
  membership: RuntimeRoleMembership | undefined,
): boolean {
  return Boolean(
    role &&
    role.can_login &&
    !role.is_superuser &&
    !role.can_create_db &&
    !role.can_create_role &&
    !role.can_replicate &&
    !role.bypasses_rls &&
    !role.inherits_privileges &&
    membership &&
    !membership.has_role_membership &&
    !membership.non_superuser_member_of_runtime_role,
  );
}

export function publicCollectionJobsExposureIsAbsent(
  exposure:
    | {
        publicHasDirectAccess: boolean;
        anonAuthenticatedHaveEffectiveAccess: boolean;
        anonAuthenticatedRolesPresent: boolean;
      }
    | undefined,
): boolean {
  return Boolean(
    exposure &&
    !exposure.publicHasDirectAccess &&
    !exposure.anonAuthenticatedHaveEffectiveAccess &&
    exposure.anonAuthenticatedRolesPresent,
  );
}

export function isAuditContractSuccessful(result: Record<string, unknown>): boolean {
  return result.auditStatus === 'COMPLETED' && result.collectionJobsContractStatus === 'PASS';
}

export function collectionJobsRuntimePrivilegesMatchContract(
  privileges: CollectionJobsRuntimePrivileges | null | undefined,
  exactUpdateColumnAllowlist: boolean,
): boolean {
  return Boolean(
    privileges?.can_use_public_schema &&
    privileges.can_select &&
    privileges.can_insert &&
    !privileges.table_wide_update &&
    !privileges.can_delete &&
    !privileges.can_truncate &&
    !privileges.can_reference &&
    !privileges.can_reference_any_column &&
    !privileges.can_trigger &&
    exactUpdateColumnAllowlist,
  );
}

function normalizePolicyExpression(value: string | null): string | null {
  return value === null ? null : value.toLowerCase().replace(/[()\s]/g, '');
}

export function collectionJobsPoliciesMatchContract(
  rows: readonly CollectionJobsPolicy[],
): boolean {
  const expectedEntries = Object.entries(expectedCollectionJobsPolicies);
  if (rows.length !== expectedEntries.length) return false;

  return expectedEntries.every(([name, expected]) => {
    const row = rows.find((candidate) => candidate.policyname === name);
    return Boolean(
      row &&
      row.permissive === expected.permissive &&
      row.command === expected.command &&
      row.roles.length === 1 &&
      row.roles[0] === 'lead_finder_discovery_runtime' &&
      normalizePolicyExpression(row.using_expression) === expected.using &&
      normalizePolicyExpression(row.check_expression) === expected.check,
    );
  });
}

export function safeFailureResult(
  stage: string,
  targetFailureReason?: HmlTargetFailureReason,
): Record<string, unknown> {
  const allowedStages = new Set([
    'CONFIG',
    'TARGET_CHECK',
    'CONNECT',
    'READ_ONLY_GUARD',
    'REGISTRIES',
    'CATALOG',
    'ACL',
    'ROLLBACK',
  ]);

  return {
    auditStatus: 'FAIL_CLOSED',
    failureStage: allowedStages.has(stage) ? stage : 'UNKNOWN',
    failureClass:
      stage === 'CONFIG'
        ? 'SECRET_ABSENT'
        : stage === 'TARGET_CHECK'
          ? 'TARGET_NOT_CONFIRMED'
          : stage === 'READ_ONLY_GUARD'
            ? 'READ_ONLY_OR_TLS_GUARD_FAILED'
            : 'DATABASE_OR_SCHEMA_CHECK_FAILED',
    rawErrorIncluded: false,
    collectionJobsContractStatus: 'NOT_PROVEN',
    globalRolePrivileges: 'NOT_AUDITED',
    releaseReadiness: 'NOT_PROVEN',
    databaseMutations: 0,
    providerCalls: 0,
    gmailCalls: 0,
    whatsappCalls: 0,
    commercialSends: 0,
    ...(stage === 'TARGET_CHECK' && targetFailureReason ? { targetFailureReason } : {}),
  };
}

function emit(result: Record<string, unknown>, exitCode = 0): void {
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exitCode = exitCode;
}

async function collectAudit(connectionString: string): Promise<Record<string, unknown>> {
  let stage = 'CONNECT';
  let sql: SqlClient | undefined;
  let connection: ReservedSqlClient | undefined;
  let transactionOpen = false;

  try {
    sql = postgres(connectionString, {
      ssl: 'verify-full',
      max: 1,
      prepare: false,
      connect_timeout: 10,
      idle_timeout: 5,
    });
    connection = await sql.reserve();

    stage = 'READ_ONLY_GUARD';
    await connection`BEGIN TRANSACTION READ ONLY`;
    transactionOpen = true;
    await connection`SET LOCAL statement_timeout = '8000ms'`;
    await connection`SET LOCAL lock_timeout = '1000ms'`;

    const guard = (
      await connection<
        {
          read_only: boolean;
          tls: boolean;
          discovery_runtime_user: boolean;
          expected_database: boolean;
        }[]
      >`
      SELECT
        current_setting('transaction_read_only') = 'on' AS read_only,
        COALESCE((SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()), false) AS tls,
        current_user = 'lead_finder_discovery_runtime' AS discovery_runtime_user,
        current_database() = 'postgres' AS expected_database
    `
    )[0];

    if (!isSafeDatabaseSession(guard)) {
      const result = safeFailureResult('READ_ONLY_GUARD');
      await connection`ROLLBACK`;
      transactionOpen = false;
      return result;
    }

    stage = 'REGISTRIES';
    const registryPresence = (
      await connection<
        {
          local_present: boolean;
          local_kind: string | null;
          local_rls: boolean;
          local_force_rls: boolean;
          supabase_present: boolean;
          supabase_kind: string | null;
          supabase_rls: boolean;
          supabase_force_rls: boolean;
        }[]
      >`
      SELECT
        local_registry.oid IS NOT NULL AS local_present,
        local_relation.relkind::text AS local_kind,
        COALESCE(local_relation.relrowsecurity, false) AS local_rls,
        COALESCE(local_relation.relforcerowsecurity, false) AS local_force_rls,
        supabase_registry.oid IS NOT NULL AS supabase_present,
        supabase_relation.relkind::text AS supabase_kind,
        COALESCE(supabase_relation.relrowsecurity, false) AS supabase_rls,
        COALESCE(supabase_relation.relforcerowsecurity, false) AS supabase_force_rls
      FROM (
        SELECT to_regclass('public.schema_migrations') AS oid
      ) local_registry
      LEFT JOIN pg_class local_relation ON local_relation.oid = local_registry.oid
      CROSS JOIN (
        SELECT to_regclass('supabase_migrations.schema_migrations') AS oid
      ) supabase_registry
      LEFT JOIN pg_class supabase_relation ON supabase_relation.oid = supabase_registry.oid
    `
    )[0];

    const registryObjects = [
      {
        present: registryPresence?.local_present,
        kind: registryPresence?.local_kind,
        rls: registryPresence?.local_rls,
        forceRls: registryPresence?.local_force_rls,
      },
      {
        present: registryPresence?.supabase_present,
        kind: registryPresence?.supabase_kind,
        rls: registryPresence?.supabase_rls,
        forceRls: registryPresence?.supabase_force_rls,
      },
    ];
    const unsafeRegistryObject = registryObjects.some(
      (registry) =>
        registry.present && (registry.kind !== 'r' || registry.rls || registry.forceRls),
    );
    if (unsafeRegistryObject) {
      const result = safeFailureResult('REGISTRIES');
      await connection`ROLLBACK`;
      transactionOpen = false;
      return result;
    }

    const localRows = registryPresence?.local_present
      ? await connection<
          { version: string }[]
        >`SELECT version::text AS version FROM public.schema_migrations ORDER BY version`
      : [];
    const supabaseRows = registryPresence?.supabase_present
      ? await connection<{ version: string; name: string }[]>`
          SELECT version::text AS version, name::text AS name
          FROM supabase_migrations.schema_migrations
          ORDER BY version
        `
      : [];
    const registries = summarizeMigrationRegistries(
      localRows,
      supabaseRows,
      Boolean(registryPresence?.local_present),
      Boolean(registryPresence?.supabase_present),
    );

    stage = 'CATALOG';
    const table = (
      await connection<
        { present: boolean; owner_oid: number | null; rls_enabled: boolean; rls_forced: boolean }[]
      >`
      SELECT
        to_regclass('public.collection_jobs') IS NOT NULL AS present,
        (
          SELECT relowner FROM pg_class
          WHERE oid = to_regclass('public.collection_jobs')
        ) AS owner_oid,
        COALESCE((
          SELECT relrowsecurity FROM pg_class
          WHERE oid = to_regclass('public.collection_jobs')
        ), false) AS rls_enabled,
        COALESCE((
          SELECT relforcerowsecurity FROM pg_class
          WHERE oid = to_regclass('public.collection_jobs')
        ), false) AS rls_forced
    `
    )[0];

    const columnRows = table?.present
      ? await connection<
          { name: string; formatted_type: string; not_null: boolean; has_default: boolean }[]
        >`
          SELECT
            attname::text AS name,
            format_type(atttypid, atttypmod) AS formatted_type,
            attnotnull AS not_null,
            atthasdef AS has_default
          FROM pg_attribute
          WHERE attrelid = to_regclass('public.collection_jobs')
            AND attnum > 0
            AND NOT attisdropped
            AND attname IN (
              'failure_provider',
              'failure_stage',
              'failure_reason',
              'failure_http_status',
              'failure_retryable'
            )
          ORDER BY attname
        `
      : [];
    const existingDiagnosticColumns = new Set(columnRows.map((row) => row.name));

    const constraintRows = table?.present
      ? await connection<{ name: string; validated: boolean; definition: string }[]>`
          SELECT
            conname::text AS name,
            convalidated AS validated,
            pg_get_constraintdef(oid, true) AS definition
          FROM pg_constraint
          WHERE conrelid = to_regclass('public.collection_jobs')
            AND conname IN (
              'collection_jobs_failure_provider_check',
              'collection_jobs_failure_stage_check',
              'collection_jobs_failure_reason_check',
              'collection_jobs_failure_http_status_check',
              'collection_jobs_failure_diagnostic_complete_check'
            )
        `
      : [];
    const constraintsByName = new Map(constraintRows.map((row) => [row.name, row]));

    stage = 'ACL';
    const runtimeRole = (
      await connection<
        {
          oid: number;
          can_login: boolean;
          is_superuser: boolean;
          can_create_db: boolean;
          can_create_role: boolean;
          can_replicate: boolean;
          bypasses_rls: boolean;
          inherits_privileges: boolean;
        }[]
      >`
      SELECT
        oid,
        rolcanlogin AS can_login,
        rolsuper AS is_superuser,
        rolcreatedb AS can_create_db,
        rolcreaterole AS can_create_role,
        rolreplication AS can_replicate,
        rolbypassrls AS bypasses_rls,
        rolinherit AS inherits_privileges
      FROM pg_roles
      WHERE rolname = 'lead_finder_discovery_runtime'
    `
    )[0];

    const membership = runtimeRole
      ? (
          await connection<RuntimeRoleMembership[]>`
          SELECT
            EXISTS (
              SELECT 1
              FROM pg_roles inherited_role
              WHERE inherited_role.oid <> ${runtimeRole.oid}
                AND pg_has_role(
                  'lead_finder_discovery_runtime',
                  inherited_role.oid,
                  'MEMBER'
                )
            ) AS has_role_membership,
            EXISTS (
              SELECT 1
              FROM pg_roles candidate_role
              WHERE candidate_role.oid <> ${runtimeRole.oid}
                AND NOT candidate_role.rolsuper
                AND pg_has_role(
                  candidate_role.oid,
                  ${runtimeRole.oid},
                  'MEMBER'
                )
            ) AS non_superuser_member_of_runtime_role
        `
        )[0]
      : undefined;

    const actualUpdateColumns =
      table?.present && runtimeRole
        ? await connection<{ name: string }[]>`
            SELECT attname::text AS name
            FROM pg_attribute
            WHERE attrelid = to_regclass('public.collection_jobs')
              AND attnum > 0
              AND NOT attisdropped
              AND has_column_privilege(
                'lead_finder_discovery_runtime',
                'public.collection_jobs',
                attname,
                'UPDATE'
              )
            ORDER BY attname
          `
        : [];

    const runtimePrivileges =
      table?.present && runtimeRole
        ? (
            await connection<CollectionJobsRuntimePrivileges[]>`
            SELECT
              has_schema_privilege('lead_finder_discovery_runtime', 'public', 'USAGE') AS can_use_public_schema,
              has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'SELECT') AS can_select,
              has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'INSERT') AS can_insert,
              has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'UPDATE') AS table_wide_update,
              has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'DELETE') AS can_delete,
              has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'TRUNCATE') AS can_truncate,
              has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'REFERENCES') AS can_reference,
              has_any_column_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'REFERENCES') AS can_reference_any_column,
              has_table_privilege('lead_finder_discovery_runtime', 'public.collection_jobs', 'TRIGGER') AS can_trigger
          `
          )[0]
        : null;

    const exposure = table?.present
      ? (
          await connection<
            {
              public_has_direct_access: boolean;
              anon_authenticated_have_effective_access: boolean;
              anon_authenticated_roles_present: boolean;
              service_role_present: boolean;
              service_role_basic_collection_jobs_access: boolean;
            }[]
          >`
          SELECT
            EXISTS (
              SELECT 1
              FROM pg_class relation
              CROSS JOIN LATERAL aclexplode(COALESCE(
                relation.relacl,
                acldefault('r', relation.relowner)
              )) privilege
              WHERE relation.oid = to_regclass('public.collection_jobs')
                AND privilege.grantee = 0
                AND privilege.privilege_type IN (
                  'SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'
                )
            ) OR EXISTS (
              SELECT 1
              FROM pg_attribute column_record
              CROSS JOIN LATERAL aclexplode(column_record.attacl) privilege
              WHERE column_record.attrelid = to_regclass('public.collection_jobs')
                AND column_record.attnum > 0
                AND NOT column_record.attisdropped
                AND privilege.grantee = 0
                AND privilege.privilege_type IN ('SELECT','INSERT','UPDATE','REFERENCES')
            ) AS public_has_direct_access,
            EXISTS (
              SELECT 1
              FROM pg_roles role_record
              WHERE role_record.rolname IN ('anon','authenticated')
                AND (
                  has_table_privilege(role_record.rolname, 'public.collection_jobs', 'SELECT')
                  OR has_table_privilege(role_record.rolname, 'public.collection_jobs', 'INSERT')
                  OR has_table_privilege(role_record.rolname, 'public.collection_jobs', 'UPDATE')
                  OR has_table_privilege(role_record.rolname, 'public.collection_jobs', 'DELETE')
                  OR has_table_privilege(role_record.rolname, 'public.collection_jobs', 'TRUNCATE')
                  OR has_table_privilege(role_record.rolname, 'public.collection_jobs', 'REFERENCES')
                  OR has_table_privilege(role_record.rolname, 'public.collection_jobs', 'TRIGGER')
                  OR EXISTS (
                    SELECT 1
                    FROM pg_attribute column_record
                    WHERE column_record.attrelid = to_regclass('public.collection_jobs')
                      AND column_record.attnum > 0
                      AND NOT column_record.attisdropped
                      AND (
                        has_column_privilege(
                          role_record.rolname,
                          'public.collection_jobs',
                          column_record.attname,
                          'SELECT'
                        )
                        OR has_column_privilege(
                          role_record.rolname,
                          'public.collection_jobs',
                          column_record.attname,
                          'INSERT'
                        )
                        OR has_column_privilege(
                          role_record.rolname,
                          'public.collection_jobs',
                          column_record.attname,
                          'UPDATE'
                        )
                        OR has_column_privilege(
                          role_record.rolname,
                          'public.collection_jobs',
                          column_record.attname,
                          'REFERENCES'
                        )
                      )
                  )
                )
            ) AS anon_authenticated_have_effective_access,
            (
              SELECT count(*) = 2
              FROM pg_roles
              WHERE rolname IN ('anon','authenticated')
            ) AS anon_authenticated_roles_present,
            EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') AS service_role_present,
            COALESCE((
              SELECT has_table_privilege('service_role', 'public.collection_jobs', 'SELECT')
                AND has_table_privilege('service_role', 'public.collection_jobs', 'INSERT')
                AND has_table_privilege('service_role', 'public.collection_jobs', 'UPDATE')
                AND has_table_privilege('service_role', 'public.collection_jobs', 'DELETE')
              FROM pg_roles WHERE rolname = 'service_role'
            ), false) AS service_role_basic_collection_jobs_access
        `
        )[0]
      : undefined;

    const policyRows = table?.present
      ? await connection<CollectionJobsPolicy[]>`
          SELECT
            policyname::text AS policyname,
            permissive::text AS permissive,
            cmd::text AS command,
            roles::text[] AS roles,
            qual::text AS using_expression,
            with_check::text AS check_expression
          FROM pg_policies
          WHERE schemaname = 'public'
            AND tablename = 'collection_jobs'
          ORDER BY policyname
        `
      : [];
    const policiesMatchContract = collectionJobsPoliciesMatchContract(policyRows);

    const updateColumnSet = new Set(actualUpdateColumns.map((row) => row.name));
    const tableWideUpdate = Boolean(runtimePrivileges?.table_wide_update);
    const exactUpdateColumnAllowlist =
      Boolean(runtimeRole) &&
      !tableWideUpdate &&
      allowedCollectionJobUpdateColumns.length === updateColumnSet.size &&
      allowedCollectionJobUpdateColumns.every((column) => updateColumnSet.has(column));

    const diagnosticColumnTypesMatch =
      columnRows.length === diagnosticColumns.length &&
      columnRows.every((row) => expectedDiagnosticColumnTypes[row.name] === row.formatted_type);
    const diagnosticColumnsNullableWithoutDefault =
      columnRows.length === diagnosticColumns.length &&
      columnRows.every((row) => !row.not_null && !row.has_default);
    const diagnosticChecksPresent = constraintsByName.size === allowedFailureConstraints.length;
    const diagnosticChecksValidated =
      diagnosticChecksPresent && [...constraintsByName.values()].every((row) => row.validated);
    const diagnosticChecksMatchContract =
      diagnosticChecksPresent &&
      allowedFailureConstraints.every((name) =>
        diagnosticConstraintDefinitionMatches(name, constraintsByName.get(name)?.definition),
      );

    const runtimeRoleOwnsCollectionJobs =
      Boolean(runtimeRole) && runtimeRole.oid === table?.owner_oid;
    const runtimeRoleAttributeChecksPass = runtimeRoleAttributesMatchContract(
      runtimeRole,
      membership,
    );
    const runtimeTablePrivilegesMatchContract = collectionJobsRuntimePrivilegesMatchContract(
      runtimePrivileges,
      exactUpdateColumnAllowlist,
    );
    const rlsContractPass = Boolean(
      table?.rls_enabled &&
      (table.rls_forced || !runtimeRoleOwnsCollectionJobs) &&
      policiesMatchContract,
    );
    const publicExposureAbsent = publicCollectionJobsExposureIsAbsent(
      exposure
        ? {
            publicHasDirectAccess: exposure.public_has_direct_access,
            anonAuthenticatedHaveEffectiveAccess: exposure.anon_authenticated_have_effective_access,
            anonAuthenticatedRolesPresent: exposure.anon_authenticated_roles_present,
          }
        : undefined,
    );
    const collectionJobsContractStatus = evaluateDatabaseContract([
      registries.exactNameParity,
      registries.migration0075Source === 'BOTH',
      Boolean(table?.present),
      columnRows.length === diagnosticColumns.length,
      diagnosticColumnTypesMatch,
      diagnosticColumnsNullableWithoutDefault,
      diagnosticChecksPresent,
      diagnosticChecksValidated,
      diagnosticChecksMatchContract,
      runtimeRoleAttributeChecksPass,
      runtimeTablePrivilegesMatchContract,
      rlsContractPass,
      publicExposureAbsent,
      Boolean(exposure?.service_role_present),
      Boolean(exposure?.service_role_basic_collection_jobs_access),
    ]);

    const result = {
      auditStatus: 'COMPLETED',
      collectionJobsContractStatus,
      globalRolePrivileges: 'NOT_AUDITED',
      releaseReadiness: 'NOT_PROVEN',
      targetProject: 'MATCH',
      connection: {
        tls: 'PASS',
        transactionReadOnly: 'PASS',
        discoveryRuntimeUser: Boolean(guard.discovery_runtime_user),
      },
      registries,
      migration0075: {
        expectedName: diagnosticMigration,
        localApplied:
          registries.migration0075Source === 'BOTH' || registries.migration0075Source === 'LOCAL',
        supabaseApplied:
          registries.migration0075Source === 'BOTH' ||
          registries.migration0075Source === 'SUPABASE',
        collectionJobsPresent: Boolean(table?.present),
        diagnosticColumnsPresent: diagnosticColumns.length === existingDiagnosticColumns.size,
        diagnosticColumnTypesMatch,
        diagnosticColumnsNullableWithoutDefault,
        diagnosticChecksPresent,
        diagnosticChecksValidated,
        diagnosticChecksMatchContract,
      },
      runtimeRole: runtimeRole
        ? {
            present: true,
            login: runtimeRole.can_login,
            superuser: runtimeRole.is_superuser,
            createDb: runtimeRole.can_create_db,
            createRole: runtimeRole.can_create_role,
            replication: runtimeRole.can_replicate,
            bypassRls: runtimeRole.bypasses_rls,
            inherit: runtimeRole.inherits_privileges,
            memberOfAnyRole: Boolean(membership?.has_role_membership),
            nonSuperuserMemberOfRuntimeRole: Boolean(
              membership?.non_superuser_member_of_runtime_role,
            ),
            roleAttributeChecksPass: runtimeRoleAttributeChecksPass,
            ownsCollectionJobs: runtimeRoleOwnsCollectionJobs,
            collectionJobsSchemaUsage: Boolean(runtimePrivileges?.can_use_public_schema),
            collectionJobsSelect: Boolean(runtimePrivileges?.can_select),
            collectionJobsInsert: Boolean(runtimePrivileges?.can_insert),
            collectionJobsTableWideUpdate: tableWideUpdate,
            collectionJobsDelete: Boolean(runtimePrivileges?.can_delete),
            collectionJobsTruncate: Boolean(runtimePrivileges?.can_truncate),
            collectionJobsReferences: Boolean(runtimePrivileges?.can_reference),
            collectionJobsAnyColumnReferences: Boolean(runtimePrivileges?.can_reference_any_column),
            collectionJobsTrigger: Boolean(runtimePrivileges?.can_trigger),
            exactCollectionJobsUpdateColumnAllowlist: exactUpdateColumnAllowlist,
            rlsEnabled: Boolean(table?.rls_enabled),
            rlsForced: Boolean(table?.rls_forced),
            policyCount: policyRows.length,
            policiesPermissive: policyRows.every((row) => row.permissive === 'PERMISSIVE'),
            policiesMatchContract,
            rlsContractPass,
          }
        : {
            present: false,
            collectionJobsTableWideUpdate: null,
            exactCollectionJobsUpdateColumnAllowlist: null,
          },
      publicExposure: exposure
        ? {
            publicDirectCollectionJobsAccess: Boolean(exposure.public_has_direct_access),
            anonAuthenticatedEffectiveCollectionJobsAccess: Boolean(
              exposure.anon_authenticated_have_effective_access,
            ),
            anonAuthenticatedRolesPresent: Boolean(exposure.anon_authenticated_roles_present),
            serviceRolePresent: Boolean(exposure.service_role_present),
            serviceRoleBasicCollectionJobsAccess: Boolean(
              exposure.service_role_basic_collection_jobs_access,
            ),
          }
        : {
            publicDirectCollectionJobsAccess: null,
            anonAuthenticatedEffectiveCollectionJobsAccess: null,
          },
      backupIdentity: 'NOT_AVAILABLE_FROM_READ_ONLY_DATABASE_CATALOGS',
      restoreRehearsal: 'NOT_RUN',
      providerCalls: 0,
      businessRowsRead: 0,
      databaseMutations: 0,
      queueMutations: 0,
      migrationWrites: 0,
      gmailCalls: 0,
      whatsappCalls: 0,
      commercialSends: 0,
    };

    stage = 'ROLLBACK';
    await connection`ROLLBACK`;
    transactionOpen = false;
    return result;
  } catch {
    return safeFailureResult(stage);
  } finally {
    if (connection && transactionOpen) {
      try {
        await connection`ROLLBACK`;
      } catch {
        // Never surface raw database errors.
      }
    }
    if (connection) {
      try {
        await connection.release();
      } catch {
        // Never surface raw connection errors.
      }
    }
    if (sql) {
      try {
        await sql.end({ timeout: 5 });
      } catch {
        // Never surface raw connection errors.
      }
    }
  }
}

async function main(): Promise<void> {
  const connectionString = process.env['HML_DATABASE_URL'];
  if (!connectionString) {
    emit(safeFailureResult('CONFIG'), 1);
    return;
  }

  const target = classifyExpectedHmlProject(connectionString);
  if (target.status !== 'PASS') {
    emit(safeFailureResult('TARGET_CHECK', target.reason), 1);
    return;
  }

  const result = await collectAudit(connectionString);
  const success = isAuditContractSuccessful(result);
  emit(result, success ? 0 : 1);
}

const executedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (executedDirectly) {
  await main();
}
