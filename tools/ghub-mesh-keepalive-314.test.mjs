// #314: the Hub's Mesh registration stays online with no dashboard request.
// Run: node --test tools/ghub-mesh-keepalive-314.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { createMeshTransport } from './ghub-mesh-transport.mjs';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function setup() {
  const calls = [];
  const state = { clock: 1_000_000, failBeat: false, timers: [], cleared: 0 };
  const fetchImpl = async (url) => {
    const path = new URL(String(url)).pathname;
    calls.push(path);
    if (path.endsWith('/join')) {
      return json({
        leaseId: 'lease', sessionToken: 'tok', expiresAt: state.clock + 3_600_000,
        meshEnrollment: { status: 'enrolled', meshId: 'hub@m', heartbeatCredential: 'cred' },
      });
    }
    if (path.endsWith('/heartbeat')) return state.failBeat ? json({}, 401) : json({ ok: true });
    return json({}, 404);
  };
  const transport = createMeshTransport({
    fetchImpl,
    now: () => state.clock,
    setTimer: (fn, ms) => { const t = { fn, ms }; state.timers.push(t); return t; },
    clearTimer: () => { state.cleared += 1; },
  });
  const count = (suffix) => calls.filter((p) => p.endsWith(suffix)).length;
  const settle = () => new Promise((r) => setImmediate(r));
  return { transport, state, count, settle };
}

test('MESH-314: ticks heartbeat with no request, a failed beat re-joins once, one timer, stop clears it', async () => {
  const { transport, state, count, settle } = setup();
  transport.startKeepAlive();
  transport.startKeepAlive();
  assert.equal(state.timers.length, 1);
  await settle();
  assert.equal(count('/join'), 1);

  state.clock += 60_000;
  state.timers[0].fn();
  await settle();
  assert.equal(count('/heartbeat'), 1);

  state.failBeat = true;
  state.clock += 60_000;
  state.timers[0].fn();
  state.timers[0].fn();
  await settle();
  assert.equal(count('/join'), 2);
  assert.equal(state.timers.length, 1);

  transport.stopKeepAlive();
  transport.stopKeepAlive();
  assert.equal(state.cleared, 1);
});

test('MESH-314: without the keep-alive no heartbeat is sent while idle', async () => {
  const { transport, state, count, settle } = setup();
  await transport.list().catch(() => {});
  const before = count('/heartbeat');
  state.clock += 600_000;
  await settle();
  assert.equal(count('/heartbeat'), before);
  assert.equal(state.timers.length, 0);
});
