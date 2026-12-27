import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDashboardMail } from './ghub-dashboard-mail.mjs';
import { createMeshTransport } from './ghub-mesh-transport.mjs';

const hub = 'hub-test@local';
const peer = 'peer-test@local';
const at = '2026-01-01T00:00:00Z';
const request = { cursor: 1, conversationId: 'request-1', logicalId: 'request-1', sender: hub, target: peer, createdAt: at, content: `[mesh from ${hub}]\nquestion`, state: 'replied', replyTo: null, purgedAt: null };
const copy = { cursor: 2, conversationId: 'copy-1', logicalId: 'reply:request-1', sender: peer, target: hub, createdAt: at, content: 'answer', state: 'accepted', replyTo: 'request-1', purgedAt: null };
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'ghub-history-'));
  const calls = [];
  const rows = [request, copy];
  let unavailable = false;
  const transport = {
    agent: 'hub',
    async historyPage(after) {
      if (unavailable) throw Error('offline');
      const entries = rows.filter(row => row.cursor > after).slice(0, 1);
      const nextCursor = entries.at(-1)?.cursor ?? after;
      return { meshId: hub, entries, nextCursor, hasMore: rows.some(row => row.cursor > nextCursor) };
    },
    async historyEvents(id) { return id === request.conversationId ? [{ type: 'replied', logicalId: 'reply:request-1', createdAt: at, content: 'answer' }] : []; },
    async send(input) { calls.push(input); return unavailable ? { status: 'unavailable' } : { status: 'accepted', conversationId: 'new-1', meshId: peer }; },
    async inbox() { throw Error('legacy inbox must not be read'); },
    async stageFor() { throw Error('legacy stage must not be read'); },
  };
  return { root, calls, unavailable: () => { unavailable = true; }, service: () => createDashboardMail({ mailDir: root, peers: [peer], meshTransport: transport }), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('HISTORY-262-1: Mesh history is reconstructed after restart with one reply, no local message text', async () => {
  const f = fixture();
  try {
    const first = await f.service().listThreads();
    const second = await f.service().listThreads();
    assert.equal(first.threads.length, 1);
    assert.deepEqual(first, second);
    const thread = await f.service().getThreadHistory(first.threads[0].thread_id);
    assert.deepEqual(thread.messages.map(m => m.body), ['question', 'answer']);
    assert.deepEqual(readdirSync(f.root), []);
  } finally { f.cleanup(); }
});

test('HISTORY-262-2: unavailable history and send fail visibly', async () => {
  const f = fixture();
  try {
    f.unavailable();
    await assert.rejects(async () => f.service().listThreads(), { status: 503 });
    await assert.rejects(async () => f.service().sendMessage({ commandId: 'cmd-fail', to: peer, body: 'private fixture' }), { status: 503 });
  } finally { f.cleanup(); }
});

test('HISTORY-262-3: accepted send is metadata only and reload reuses receipt', async () => {
  const f = fixture();
  try {
    const input = { commandId: 'cmd-send', to: peer, body: 'private fixture' };
    const first = await f.service().sendMessage(input);
    const second = await f.service().sendMessage(input);
    assert.equal(first.outcome.stage, 'accepted');
    assert.equal(first.outcome.conversation_id, 'new-1');
    assert.equal(second.duplicate, true);
    assert.equal(f.calls.length, 1);
    assert.equal(readdirSync(f.root).includes('messages'), false);
    assert.equal(readFileSync(join(f.root, 'owner-mail-receipts.json'), 'utf8').includes(input.body), false);
  } finally { f.cleanup(); }
});

test('HISTORY-262-4: history RPC uses the hub credential and rejects errors', async () => {
  const calls = [];
  const transport = createMeshTransport({ fetchImpl: async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ body, headers: options.headers });
    if (url.endsWith('/join')) return Response.json({ leaseId: 'fixture', sessionToken: 'fixture', meshEnrollment: { status: 'enrolled', meshId: hub, heartbeatCredential: 'fixture-capability' } });
    return Response.json({ jsonrpc: '2.0', id: body.id, ...(body.method === 'history/list' ? { result: { entries: [request], nextCursor: 1, hasMore: false } } : { error: { code: -32603 } }) });
  } });
  assert.equal((await transport.historyPage(0)).meshId, hub);
  assert.equal(calls[1].headers.authorization, 'Bearer fixture-capability');
  await assert.rejects(() => transport.historyEvents('request-1'));
});

test('HISTORY-262-5: a purged canonical reply cannot be resurrected by a routed copy', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ghub-history-'));
  try {
    const transport = {
      async historyPage() { return { meshId: hub, entries: [request, copy], nextCursor: 2, hasMore: false }; },
      async historyEvents(id) {
        return id === request.conversationId ? [{ type: 'replied', logicalId: 'reply:request-1', createdAt: at, content: null, purgedAt: at }] : [];
      },
      async send() {}, async inbox() {}, async stageFor() {},
    };
    const mail = createDashboardMail({ mailDir: root, peers: [peer], meshTransport: transport });
    const thread = await mail.getThreadHistory(request.conversationId);
    assert.deepEqual(thread.messages.map(message => message.body), ['question', '[Message expired]']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('HISTORY-262-6: an unconfirmed send retries the same exact recipient and key after restart', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ghub-history-'));
  try {
    const calls = [];
    const transport = {
      async historyPage() { return { meshId: hub, entries: [], nextCursor: 0, hasMore: false }; },
      async historyEvents() { return []; },
      async list() { return calls.length ? { 'peer-other@local': { status: 'online' } } : { [peer]: { status: 'online' } }; },
      async send(input) {
        calls.push(input);
        if (calls.length === 1) throw Error('lost acknowledgement');
        return { status: 'accepted', conversationId: 'new-1' };
      },
      async inbox() {}, async stageFor() {},
    };
    const service = () => createDashboardMail({ mailDir: root, peers: ['peer'], meshTransport: transport });
    const input = { commandId: 'cmd-retry', to: 'peer', body: 'fixture' };
    await assert.rejects(() => service().sendMessage(input), { status: 503 });
    await assert.rejects(() => service().sendMessage({ ...input, body: 'changed' }), { status: 409 });
    assert.equal(service().getReceipt(input.commandId), null);
    assert.equal((await service().sendMessage(input)).outcome.conversation_id, 'new-1');
    assert.deepEqual(calls[0], calls[1]);
    assert.equal(calls[1].to, peer);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('HISTORY-262-7: invalid page cursors fail instead of returning partial history', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ghub-history-'));
  try {
    const transport = {
      async historyPage() { return { meshId: hub, entries: [request], nextCursor: 0, hasMore: true }; },
      async historyEvents() { throw Error('unexpected events call'); },
      async send() {}, async inbox() {}, async stageFor() {},
    };
    await assert.rejects(() => createDashboardMail({ mailDir: root, meshTransport: transport }).listThreads(), { status: 503 });
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('HISTORY-262-8: unauthorized history returns unavailable and never reads local mail', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ghub-history-'));
  try {
    const transport = createMeshTransport({ fetchImpl: async (url) => {
      if (url.endsWith('/join')) return Response.json({ leaseId: 'fixture', sessionToken: 'fixture', meshEnrollment: { status: 'enrolled', meshId: hub, heartbeatCredential: 'fixture-capability' } });
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    } });
    await assert.rejects(() => createDashboardMail({ mailDir: root, meshTransport: transport }).listThreads(), { status: 503 });
    assert.deepEqual(readdirSync(root), []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
