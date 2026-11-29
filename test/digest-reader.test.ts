import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readNight, readNightCounts } from '../src/digest/reader.js';

const temporaryDirectories: string[] = [];

function createRunsDir(): string {
  const directory = mkdtempSync(join(tmpdir(), 'rig-digest-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('readNight', () => {
  it('aggregates the five jobs in the 2026-10-28 fixture and counts its malformed line', () => {
    const { rows, badLines } = readNight('runs', '2026-10-28');
    const byJob = new Map(rows.map((row) => [row.job, row]));

    expect(badLines).toBe(1);
    expect([...byJob.keys()]).toHaveLength(5);
    expect(byJob.get('rig/rotate-logs')).toEqual({
      job: 'rig/rotate-logs',
      owner: 'lane-07',
      runs: 1,
      retries: 0,
      lastStatus: 'ok',
      lastError: null,
      firstAt: '2026-10-28T23:00:02+01:00',
      lastAt: '2026-10-28T23:00:02+01:00',
    });
    expect(byJob.get('lane/sync')).toEqual({
      job: 'lane/sync',
      owner: 'rook',
      runs: 8,
      retries: 1,
      lastStatus: 'ok',
      lastError: null,
      firstAt: '2026-10-28T23:00:06+01:00',
      lastAt: '2026-10-29T05:00:04+01:00',
    });
    expect(byJob.get('fixtures/refresh')).toEqual({
      job: 'fixtures/refresh',
      owner: 'rook',
      runs: 4,
      retries: 3,
      lastStatus: 'ok',
      lastError: null,
      firstAt: '2026-10-29T01:30:00+01:00',
      lastAt: '2026-10-29T01:37:00+01:00',
    });
    expect(byJob.get('notes/backup')).toEqual({
      job: 'notes/backup',
      owner: 'lane-07',
      runs: 1,
      retries: 0,
      lastStatus: 'fail',
      lastError: 'quota exceeded',
      firstAt: '2026-10-29T04:00:01+01:00',
      lastAt: '2026-10-29T04:00:01+01:00',
    });
    expect(byJob.get('digest/render')).toEqual({
      job: 'digest/render',
      owner: null,
      runs: 1,
      retries: 0,
      lastStatus: 'ok',
      lastError: null,
      firstAt: '2026-10-29T05:41:09+01:00',
      lastAt: '2026-10-29T05:41:09+01:00',
    });
  });

  it('counts malformed records, keeps null owners, and ignores blank lines', () => {
    const runsDir = createRunsDir();
    const fixture = [
      '{"at":"2026-10-28T01:00:00+01:00","job":"job/a","status":"retry","owner":null,"error":"temporary"}',
      '',
      'not json',
      '{"at":"2026-10-28T01:01:00+01:00","job":"job/a","status":"ok","owner":null}',
      '{"at":"2026-10-28T01:02:00+01:00","job":"job/b","status":"unknown","owner":"rook"}',
      '',
    ].join('\n');
    writeFileSync(join(runsDir, '2026-10-28.jsonl'), fixture);

    const result = readNight(runsDir, '2026-10-28');

    expect(result).toEqual({
      badLines: 2,
      rows: [
        {
          job: 'job/a',
          owner: null,
          runs: 2,
          retries: 1,
          lastStatus: 'ok',
          lastError: null,
          firstAt: '2026-10-28T01:00:00+01:00',
          lastAt: '2026-10-28T01:01:00+01:00',
        },
      ],
    });
  });

  it('does not alter the read-only fixture', () => {
    const fixturePath = join('runs', '2026-10-28.jsonl');
    const before = readFileSync(fixturePath, 'utf8');

    readNight('runs', '2026-10-28');

    expect(readFileSync(fixturePath, 'utf8')).toBe(before);
  });
});

describe('readNightCounts', () => {
  it('counts each valid record status and ignores malformed lines', () => {
    const counts = readNightCounts('runs', '2026-10-28');

    expect(counts).toEqual({ ok: 10, retry: 4, fail: 1 });
  });

  it('ignores malformed and blank lines when counting', () => {
    const runsDir = createRunsDir();
    writeFileSync(
      join(runsDir, '2026-10-28.jsonl'),
      [
        '{"at":"2026-10-28T01:00:00+01:00","job":"job/a","status":"retry","owner":null}',
        'not json',
        '{"at":"2026-10-28T01:01:00+01:00","job":"job/a","status":"ok","owner":null}',
        '{"at":"2026-10-28T01:02:00+01:00","job":"job/b","status":"unknown","owner":"rook"}',
        '',
      ].join('\n'),
    );

    expect(readNightCounts(runsDir, '2026-10-28')).toEqual({ ok: 1, retry: 1, fail: 0 });
  });

  it('returns missing counts when a night file is gone', () => {
    expect(readNightCounts(createRunsDir(), '2026-10-28')).toBeNull();
  });
});
