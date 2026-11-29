export type DigestRow = {
  job: string;
  owner: string | null;
  runs: number;
  retries: number;
  lastStatus: 'ok' | 'retry' | 'fail';
  lastError: string | null;
  firstAt: string;
  lastAt: string;
};

export type RunCounts = {
  ok: number;
  retry: number;
  fail: number;
};

export { readNight } from './reader.js';
