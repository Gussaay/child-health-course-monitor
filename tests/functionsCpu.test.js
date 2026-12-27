// The project's Cloud Run CPU quota is used by running copies of the functions.
// Past it Google refuses to start more and functions answer 503, so a whole
// CPU is for the functions that need one (see functions/index.js).
import { describe, it, expect, beforeAll } from 'vitest';
import { execFileSync } from 'node:child_process';

// Keep lists or books in memory for everyone, so they serve many requests per copy.
const FULL_CPU = ['aiAssistant', 'aiBooks', 'dashboardKpis', 'facilityDashboardCopy', 'homeCopy', 'mentorshipCopy', 'publicMentorshipCopy'];

let list;
beforeAll(() => {
  const script = `const m = require('./functions/index.js');
    console.log('@@' + JSON.stringify(Object.keys(m).map((name) => {
      const e = m[name].__endpoint;
      return { name, gen: e.platform, cpu: e.cpu, concurrency: e.concurrency, memory: e.availableMemoryMb };
    })));`;
  const out = execFileSync('node', ['-e', script], { env: { ...process.env, GCLOUD_PROJECT: 'demo-test' }, encoding: 'utf8' });
  list = JSON.parse(out.split('@@').pop()).filter((f) => f.gen === 'gcfv2');
}, 60000);

describe('functions CPU', () => {
  it('only the listed functions take a whole CPU', () => {
    expect(list.length).toBeGreaterThan(30);
    expect(list.filter((f) => f.cpu !== 'gcf_gen1').map((f) => f.name).sort()).toEqual(FULL_CPU);
  });
  it('a function with part of a CPU does not ask for what Google refuses it', () => {
    list.filter((f) => f.cpu === 'gcf_gen1').forEach((f) => {
      expect(typeof f.concurrency === 'number' ? f.concurrency : 1, f.name).toBe(1);
      expect(f.memory || 256, f.name).toBeLessThanOrEqual(1024);
    });
  });
});
