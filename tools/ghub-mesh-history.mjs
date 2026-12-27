import { createHash } from 'node:crypto';
import { stageFromEvents } from './ghub-mesh-transport.mjs';

function bodyOf(content, sender, replyTo, purgedAt) {
  if (content === null || purgedAt) return '[Message expired]';
  const header = replyTo
    ? `[mesh reply from ${sender} re conversation_id=${replyTo}]\n`
    : `[mesh from ${sender}]\n`;
  return content.startsWith(header) ? content.slice(header.length) : content;
}

function logicalReplyId(id) {
  return 'z-reply-' + createHash('sha256').update(id).digest('hex');
}

export async function readMeshHistory(transport, actor, metadata) {
  const rows = [];
  let cursor = 0;
  let identity;
  for (;;) {
    const page = await transport.historyPage(cursor);
    if (!page || typeof page.meshId !== 'string' || (identity && identity !== page.meshId)
      || !Array.isArray(page.entries) || typeof page.hasMore !== 'boolean') throw Error('Invalid history page');
    identity = page.meshId;
    for (const row of page.entries) {
      if (!Number.isSafeInteger(row.cursor) || row.cursor <= cursor
        || typeof row.conversationId !== 'string' || typeof row.sender !== 'string'
        || typeof row.target !== 'string' || ![row.sender, row.target].includes(identity)
        || typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt))
        || (row.content !== null && typeof row.content !== 'string')) throw Error('Invalid history row');
      cursor = row.cursor;
      rows.push(row);
    }
    if (page.nextCursor !== cursor || (page.hasMore && !page.entries.length)) throw Error('Invalid history cursor');
    if (!page.hasMore) break;
  }
  const messages = new Map();
  function threadFor(id) {
    return metadata.get(id)?.threadId ?? id;
  }
  function nameFor(value, meta) {
    return value === identity ? actor : (meta?.target === value ? meta.to : value);
  }
  for (const row of rows) {
    const parent = row.replyTo ?? row.conversationId;
    const meta = metadata.get(parent);
    const id = row.replyTo ? logicalReplyId(parent) : row.conversationId;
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
    // A canonical reply event wins even if its retained content has expired.
    if (!row.replyTo || !messages.has(id)) messages.set(id, message);
    for (const event of events) {
      if (event.type !== 'replied') continue;
      if (typeof event.createdAt !== 'string' || (event.content !== null && typeof event.content !== 'string')) throw Error('Invalid history reply');
      const replyId = logicalReplyId(row.conversationId);
      messages.set(replyId, {
        id: replyId, threadId: threadFor(row.conversationId),
        from: nameFor(row.target, meta), to: nameFor(row.sender, meta),
        body: bodyOf(event.content, row.target, row.conversationId, event.purgedAt),
        createdAt: event.createdAt, replyTo: row.conversationId,
        meshPeer: row.sender === identity ? row.target : row.sender,
        delivery: { stage: 'answered', state: 'replied', provenance: 'mesh-conversation', observed_at: event.createdAt },
      });
    }
  }
  return [...messages.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
