export const assertDisposableRestoreTestTarget = (
  databaseUrl: string | undefined,
  destructiveOptIn: string | undefined,
): string => {
  if (!databaseUrl || destructiveOptIn !== 'true') {
    throw new Error('RESTORE_TEST_DESTRUCTIVE_OPT_IN_REQUIRED');
  }

  let target: URL;
  try {
    target = new URL(databaseUrl);
  } catch {
    throw new Error('RESTORE_TEST_INVALID_DATABASE_URL');
  }

  if (
    !['postgres:', 'postgresql:'].includes(target.protocol) ||
    !['localhost', '127.0.0.1'].includes(target.hostname) ||
    target.port !== '5432' ||
    target.pathname !== '/leadfinder' ||
    target.search !== '' ||
    target.hash !== ''
  ) {
    throw new Error('RESTORE_TEST_TARGET_MUST_BE_LOCAL_LEADFINDER');
  }

  return databaseUrl;
};
