import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

type DigestResponse = {
  rows: Array<{ job: string }>;
  badLines: number;
};

const temporaryDirectories: string[] = [];

function createRunsDir(): string {
  const directory = mkdtempSync(join(tmpdir(), 'rig-digest-routes-'));
  temporaryDirectories.push(directory);
  return directory;
}

function writeNight(runsDir: string, night: string, contents: string): void {
  writeFileSync(join(runsDir, `${night}.jsonl`), contents);
}

function htmlJobs(html: string): string[] {
  return [...html.matchAll(/<tr><td>([^<]+)<\/td>/g)]
    .map(([, job]) => job)
    .filter((job): job is string => job !== undefined);
}

async function readDigest(response: Response): Promise<DigestResponse> {
  return (await response.json()) as DigestResponse;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('digest routes', () => {
  it('serves the same sorted jobs as HTML and JSON', async () => {
    const runsDir = createRunsDir();
    const night = '2026-10-30';
    writeNight(
      runsDir,
      night,
      [
        '{"at":"2026-10-30T01:00:00+01:00","job":"zeta/job","status":"ok","owner":"rook"}',
        '{"at":"2026-10-30T01:01:00+01:00","job":"alpha/job","status":"retry","owner":"lane-07"}',
      ].join('\n'),
    );
    const app = createApp({
      adapter: 'shim',
      installed: '2026-10-29T14:06:00+01:00',
      beatEverySeconds: 60,
      runsDir,
    });

    const [jsonResponse, htmlResponse] = await Promise.all([
      app.request(`/api/digest/${night}`),
      app.request(`/digest/${night}`),
    ]);
    const digest = await readDigest(jsonResponse);
    const html = await htmlResponse.text();

    expect(jsonResponse.status).toBe(200);
    expect(htmlResponse.status).toBe(200);
    expect(digest.rows.map((row) => row.job)).toEqual(['alpha/job', 'zeta/job']);
    expect(htmlJobs(html)).toEqual(digest.rows.map((row) => row.job));
  });

  it('returns 404 for a night that is missing from the temporary runs directory', async () => {
    const runsDir = createRunsDir();
    const night = '2026-10-31';
    const app = createApp({
      adapter: 'shim',
      installed: '2026-10-29T14:06:00+01:00',
      beatEverySeconds: 60,
      runsDir,
    });

    const [jsonResponse, htmlResponse] = await Promise.all([
      app.request(`/api/digest/${night}`),
      app.request(`/digest/${night}`),
    ]);

    expect(jsonResponse.status).toBe(404);
    expect(htmlResponse.status).toBe(404);
    expect(await htmlResponse.text()).toContain('not found');
  });

  it('serves an empty night as empty JSON rows and an empty page', async () => {
    const runsDir = createRunsDir();
    const night = '2026-11-01';
    writeNight(runsDir, night, '');
    const app = createApp({
      adapter: 'shim',
      installed: '2026-10-29T14:06:00+01:00',
      beatEverySeconds: 60,
      runsDir,
    });

    const [jsonResponse, htmlResponse] = await Promise.all([
      app.request(`/api/digest/${night}`),
      app.request(`/digest/${night}`),
    ]);
    const digest = await readDigest(jsonResponse);
    const html = await htmlResponse.text();

    expect(jsonResponse.status).toBe(200);
    expect(htmlResponse.status).toBe(200);
    expect(digest).toEqual({ rows: [], badLines: 0 });
    expect(html).toContain('nothing ran');
    expect(htmlJobs(html)).toEqual(digest.rows.map((row) => row.job));
  });

  it('counts malformed lines and keeps HTML and JSON jobs in the same sorted order', async () => {
    const runsDir = createRunsDir();
    const night = '2026-11-02';
    writeNight(
      runsDir,
      night,
      [
        'not json',
        '{"at":"2026-11-02T01:00:00+01:00","job":"zeta/job","status":"ok","owner":"rook"}',
        '{"at":"2026-11-02T01:01:00+01:00","job":"alpha/job","status":"fail","owner":null,"error":"offline"}',
      ].join('\n'),
    );
    const app = createApp({
      adapter: 'shim',
      installed: '2026-10-29T14:06:00+01:00',
      beatEverySeconds: 60,
      runsDir,
    });

    const [jsonResponse, htmlResponse] = await Promise.all([
      app.request(`/api/digest/${night}`),
      app.request(`/digest/${night}`),
    ]);
    const digest = await readDigest(jsonResponse);
    const html = await htmlResponse.text();

    expect(jsonResponse.status).toBe(200);
    expect(htmlResponse.status).toBe(200);
    expect(digest.badLines).toBe(1);
    expect(digest.rows.map((row) => row.job)).toEqual(['alpha/job', 'zeta/job']);
    expect(htmlJobs(html)).toEqual(digest.rows.map((row) => row.job));
  });
});
