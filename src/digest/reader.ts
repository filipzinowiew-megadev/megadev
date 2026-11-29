import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DigestRow, RunCounts } from './types.js';

type RunRecord = {
  at: string;
  job: string;
  status: DigestRow['lastStatus'];
  owner: string | null;
  error?: string;
};

function parseRunRecord(line: string): RunRecord | null {
  let value: unknown;

  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const record = value as Record<string, unknown>;
  if (
    typeof record.at !== 'string' ||
    record.at.length === 0 ||
    typeof record.job !== 'string' ||
    record.job.length === 0 ||
    (record.status !== 'ok' && record.status !== 'retry' && record.status !== 'fail') ||
    !('owner' in record) ||
    (record.owner !== null && typeof record.owner !== 'string') ||
    ('error' in record && typeof record.error !== 'string')
  ) {
    return null;
  }

  return {
    at: record.at,
    job: record.job,
    status: record.status,
    owner: record.owner,
    ...(typeof record.error === 'string' ? { error: record.error } : {}),
  };
}

export function readNightCounts(runsDir: string, night: string): RunCounts | null {
  let contents: string;

  try {
    contents = readFileSync(join(runsDir, `${night}.jsonl`), 'utf8');
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return null;
    }
    throw error;
  }

  const counts: RunCounts = { ok: 0, retry: 0, fail: 0 };
  for (const line of contents.split(/\r?\n/)) {
    if (line.trim() === '') continue;

    const record = parseRunRecord(line);
    if (record !== null) counts[record.status] += 1;
  }

  return counts;
}

export function readNight(runsDir: string, night: string): { rows: DigestRow[]; badLines: number } {
  const contents = readFileSync(join(runsDir, `${night}.jsonl`), 'utf8');
  const jobs = new Map<string, DigestRow>();
  let badLines = 0;

  for (const line of contents.split(/\r?\n/)) {
    if (line.trim() === '') continue;

    const record = parseRunRecord(line);
    if (record === null) {
      badLines += 1;
      continue;
    }

    const row = jobs.get(record.job);
    if (row === undefined) {
      jobs.set(record.job, {
        job: record.job,
        owner: record.owner,
        runs: 1,
        retries: record.status === 'retry' ? 1 : 0,
        lastStatus: record.status,
        lastError: record.error ?? null,
        firstAt: record.at,
        lastAt: record.at,
      });
      continue;
    }

    row.runs += 1;
    if (record.status === 'retry') row.retries += 1;
    row.lastStatus = record.status;
    row.lastError = record.error ?? null;
    row.lastAt = record.at;
  }

  return { rows: [...jobs.values()], badLines };
}
