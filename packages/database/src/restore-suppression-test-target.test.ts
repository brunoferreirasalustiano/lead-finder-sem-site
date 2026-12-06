import { describe, expect, it } from 'vitest';
import { assertDisposableRestoreTestTarget } from './restore-suppression-test-target.js';

describe('restore suppression destructive test target guard', () => {
  it('requires explicit opt-in and a local disposable database', () => {
    const localUrl = 'postgresql://leadfinder:integration-only@127.0.0.1:5432/leadfinder';
    expect(assertDisposableRestoreTestTarget(localUrl, 'true')).toBe(localUrl);
    expect(() => assertDisposableRestoreTestTarget(localUrl, undefined)).toThrow(
      'RESTORE_TEST_DESTRUCTIVE_OPT_IN_REQUIRED',
    );
    expect(() =>
      assertDisposableRestoreTestTarget(
        'postgresql://leadfinder:secret@db.example.com:5432/leadfinder',
        'true',
      ),
    ).toThrow('RESTORE_TEST_TARGET_MUST_BE_LOCAL_LEADFINDER');
    expect(() =>
      assertDisposableRestoreTestTarget(
        'postgresql://leadfinder:integration-only@127.0.0.1:5432/production',
        'true',
      ),
    ).toThrow('RESTORE_TEST_TARGET_MUST_BE_LOCAL_LEADFINDER');
    expect(() =>
      assertDisposableRestoreTestTarget(
        'postgresql://leadfinder:integration-only@127.0.0.1:5433/leadfinder',
        'true',
      ),
    ).toThrow('RESTORE_TEST_TARGET_MUST_BE_LOCAL_LEADFINDER');
    expect(() =>
      assertDisposableRestoreTestTarget(
        'postgresql://leadfinder:integration-only@127.0.0.1:5432/leadfinder?host=db.example.com',
        'true',
      ),
    ).toThrow('RESTORE_TEST_TARGET_MUST_BE_LOCAL_LEADFINDER');
  });

  it('rejects malformed database URLs without reflecting their content', () => {
    expect(() => assertDisposableRestoreTestTarget('not-a-database-url', 'true')).toThrow(
      'RESTORE_TEST_INVALID_DATABASE_URL',
    );
  });
});
