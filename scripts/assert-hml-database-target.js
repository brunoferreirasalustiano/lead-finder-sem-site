import process from 'node:process';
import { URL } from 'node:url';

const expectedProjectRef = 'ondvzdvlwntrnieodifi';
const expectedApiHost = 'lead-finder-api-hml.onrender.com';
const expectedRuntimeRole = 'lead_finder_discovery_runtime';
const args = process.argv.slice(2);
const apiOnly = args.length === 1 && args[0] === '--api-only';

function isValidApiTarget(value) {
  if (typeof value !== 'string' || value.length === 0 || value !== value.trim()) return false;

  try {
    const target = new URL(value);
    return (
      target.protocol === 'https:' &&
      target.hostname === expectedApiHost &&
      ['', '443'].includes(target.port) &&
      target.username === '' &&
      target.password === '' &&
      target.pathname === '/' &&
      target.search === '' &&
      target.hash === ''
    );
  } catch {
    return false;
  }
}

function isValidDatabaseTarget(value) {
  if (typeof value !== 'string' || value.length === 0 || value !== value.trim()) return false;

  try {
    const target = new URL(value);
    const username = decodeURIComponent(target.username);
    const host = target.hostname.toLowerCase();
    const directHost = host === `db.${expectedProjectRef}.supabase.co`;
    const poolerHost = /^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/u.test(host);
    const directRole = username === expectedRuntimeRole;
    const poolerRole = username === `${expectedRuntimeRole}.${expectedProjectRef}`;
    const validPort = ['5432', '6543'].includes(target.port) || target.port === '';
    const queryEntries = [...target.searchParams.entries()];
    const validTlsQuery =
      queryEntries.length === 0 ||
      (queryEntries.length === 1 &&
        queryEntries[0][0] === 'sslmode' &&
        ['require', 'verify-ca', 'verify-full'].includes(queryEntries[0][1].toLowerCase()));

    return (
      ['postgres:', 'postgresql:'].includes(target.protocol) &&
      target.password.length > 0 &&
      target.pathname === '/postgres' &&
      validTlsQuery &&
      target.hash === '' &&
      validPort &&
      ((directHost && directRole) || (poolerHost && poolerRole))
    );
  } catch {
    return false;
  }
}

if (args.length > 0 && !apiOnly) {
  process.stderr.write('HML_TARGET_MODE=REJECTED\n');
  process.exitCode = 1;
} else if (!isValidApiTarget(process.env.HML_API_URL)) {
  process.stderr.write('HML_API_TARGET=REJECTED\n');
  process.exitCode = 1;
} else if (apiOnly) {
  process.stdout.write('HML_API_TARGET=CONFIRMED\n');
} else if (!isValidDatabaseTarget(process.env.DATABASE_URL)) {
  process.stderr.write('HML_DATABASE_TARGET=REJECTED\n');
  process.exitCode = 1;
} else {
  process.stdout.write('HML_API_TARGET=CONFIRMED\n');
  process.stdout.write('HML_DATABASE_TARGET=CONFIRMED\n');
}
