import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { stageFromEvents } from './ghub-mesh-transport.mjs';

function bodyOf(content, sender, replyTo, purgedAt) {
  if (content === null || purgedAt) return '[Message expired]';
  const header = replyTo
    ? `[mesh reply from ${sender} re conversation_id=${replyTo}]\n`
    : `[mesh from ${sender}]\n`;
  return content.startsWith(header) ? content.slice(header.length) : content;
}

function logicalReplyId(id, sequence) {
  return 'z-reply-' + createHash('sha256').update(JSON.stringify([id, sequence])).digest('hex');
}

export async function readMeshHistory(transport, actor, metadata) {
  const rows = new Map();
  let cursor = 0;
  let identity;
  for (let pageNumber = 1; ; pageNumber++) {
    const previousCursor = cursor;
    const page = await transport.historyPage(cursor);
    if (!page || typeof page.meshId !== 'string' || (identity && identity !== page.meshId)
      || !Array.isArray(page.entries) || page.entries.length > 100 || typeof page.hasMore !== 'boolean') throw Error('Invalid history page');
    identity = page.meshId;
    for (const row of page.entries) {
      if (!Number.isSafeInteger(row.cursor) || row.cursor < 1
        || typeof row.conversationId !== 'string' || typeof row.sender !== 'string'
        || typeof row.target !== 'string' || ![row.sender, row.target].includes(identity)
        || typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt))
        || (row.content !== null && typeof row.content !== 'string')) throw Error('Invalid history row');
      const existing = rows.get(row.conversationId);
      if (existing) {
        if (!isDeepStrictEqual(existing, row)) throw Error('Conflicting history row');
        continue;
      }
      if (row.cursor <= cursor) throw Error('Invalid history row');
      cursor = row.cursor;
      rows.set(row.conversationId, row);
    }
    if (page.nextCursor !== cursor || (page.hasMore && cursor <= previousCursor)) throw Error('Invalid history cursor');
    if (!page.hasMore) break;
    if (pageNumber === 100) throw Error('History page limit exceeded');
  }
  const messages = new Map();
  const canonicalReplies = new Map();
  const routedReplies = [];
  function threadFor(id) {
    return metadata.get(id)?.threadId ?? id;
  }
  function nameFor(value, meta) {
    return value === identity ? actor : (meta?.target === value ? meta.to : value);
  }
  for (const row of rows.values()) {
    const parent = row.replyTo ?? row.conversationId;
    const meta = metadata.get(parent);
    const id = row.conversationId;
    const events = await transport.historyEvents(row.conversationId, identity);
    if (!Array.isArray(events)) throw Error('Invalid history events');
    const delivery = stageFromEvents(row.state === 'expired' || row.state === 'unknown-outcome'
      ? [...events, { type: 'failed' }] : events);
    const current = events.find(event => event.type === 'accepted' || event.type === 'queued');
    const content = current && (current.content === null || typeof current.content === 'string') ? current.content : row.content;
    const { stage, state, provenance, observed_at } = delivery;
    const message = {
      id, threadId: threadFor(parent), from: nameFor(row.sender, meta), to: nameFor(row.target, meta),
      body: bodyOf(content, row.sender, row.replyTo, row.purgedAt ?? current?.purgedAt), createdAt: row.createdAt,
      meshPeer: row.sender === identity ? row.target : row.sender,
      ...(row.replyTo ? { replyTo: parent } : {}),
      delivery: { stage, state, provenance, observed_at },
    };
    if (row.replyTo) routedReplies.push(message);
    else messages.set(id, message);
    for (const event of events) {
      if (event.type !== 'replied') continue;
      if (!Number.isSafeInteger(event.sequence) || event.sequence < 1 || typeof event.createdAt !== 'string'
        || (event.content !== null && typeof event.content !== 'string')) throw Error('Invalid history reply');
      const replyId = logicalReplyId(row.conversationId, event.sequence);
      if (messages.has(replyId)) throw Error('Duplicate history reply sequence');
      const reply = {
        id: replyId, threadId: threadFor(row.conversationId),
        from: nameFor(row.target, meta), to: nameFor(row.sender, meta),
        body: bodyOf(event.content, row.target, row.conversationId, event.purgedAt),
        createdAt: event.createdAt, replyTo: row.conversationId,
        meshPeer: row.sender === identity ? row.target : row.sender,
        delivery: { stage: 'answered', state: 'replied', provenance: 'mesh-conversation', observed_at: event.createdAt },
      };
      messages.set(replyId, reply);
      const canonical = canonicalReplies.get(row.conversationId) ?? [];
      canonical.push({ reply, purged: event.content === null || Boolean(event.purgedAt) });
      canonicalReplies.set(row.conversationId, canonical);
    }
  }
  // The legacy gateway identifies a routed copy only by its parent. Pair copies
  // with canonical events one-to-one, and never recover text from an expired event.
  for (const routed of routedReplies) {
    const candidates = canonicalReplies.get(routed.replyTo) ?? [];
    const match = candidates.find(entry => !entry.purged && entry.reply.from === routed.from
      && entry.reply.to === routed.to && entry.reply.body === routed.body);
    if (match) {
      candidates.splice(candidates.indexOf(match), 1);
      continue;
    }
    const expired = candidates.filter(entry => entry.purged && entry.reply.from === routed.from && entry.reply.to === routed.to);
    if (expired.length) {
      const siblings = routedReplies.filter(copy => copy.replyTo === routed.replyTo && copy.from === routed.from && copy.to === routed.to);
      if (siblings.length === 1 && expired.length === 1) {
        candidates.splice(candidates.indexOf(expired[0]), 1);
        continue;
      }
      // Identity is ambiguous once canonical content is purged. Keep distinct
      // routed records visible without exposing potentially expired text.
      routed.body = '[Message expired]';
    }
    messages.set(routed.id, routed);
  }
  return [...messages.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
