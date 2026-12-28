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

test('MESH-314: a 401 retry joins instead of reusing a session whose heartbeat is in flight', async () => {
  const joins = [];
  const sentTokens = [];
  let release401;
  let releaseBeat;
  const hold401 = new Promise((r) => { release401 = r; });
  const holdBeat = new Promise((r) => { releaseBeat = r; });
  let clock = 1_000_000;
  const fetchImpl = async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/join')) {
      joins.push(joins.length + 1);
      return json({
        leaseId: 'lease', sessionToken: `tok${joins.length}`, expiresAt: clock + 3_600_000,
        meshEnrollment: { status: 'enrolled', meshId: 'hub@m', heartbeatCredential: 'cred' },
      });
    }
    if (path.endsWith('/heartbeat')) { await holdBeat; return json({ ok: true }); }
    const sent = JSON.parse(init.body).sessionToken;
    sentTokens.push(sent);
    if (sent === 'tok1') { await hold401; return json({}, 401); }
    return json({ ok: true });
  };
  const transport = createMeshTransport({
    fetchImpl, now: () => clock, setTimer: () => ({}), clearTimer: () => {},
  });
  const settle = () => new Promise((r) => setImmediate(r));
  // The request starts first and its 401 is held.
  const pending = transport.list();
  await settle();
  assert.deepEqual(sentTokens, ['tok1']);
  // A keep-alive tick starts a heartbeat that stays pending.
  clock += 60_000;
  transport.startKeepAlive();
  await settle();
  // The 401 is released while the heartbeat call is pending.
  release401();
  await settle();
  releaseBeat();
  await pending;
  assert.equal(joins.length, 2);
  assert.deepEqual(sentTokens, ['tok1', 'tok2']);
});

test('MESH-314: the dashboard server starts the keep-alive on listening and stops it on close', async () => {
  const { once } = await import('node:events');
  const { createDashboardServer } = await import('./ghub-dashboard.mjs');
  const events = [];
  const meshTransport = {
    startKeepAlive: () => events.push('start'),
    stopKeepAlive: () => events.push('stop'),
    list: async () => ({}),
  };
  const server = createDashboardServer({
    config: { repositories: [] }, sessionToken: 'test-token', meshTransport,
  });
  assert.deepEqual(events, []);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  assert.deepEqual(events, ['start']);
  await new Promise((resolve) => server.close(resolve));
  assert.deepEqual(events, ['start', 'stop']);
});
