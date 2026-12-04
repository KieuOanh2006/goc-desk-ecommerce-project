const crypto = require('node:crypto');

const DEFAULT_TTL_MS = 120_000;
const MAX_MESSAGES = 200;
const MAX_TOTAL_MESSAGE_BYTES = 8 * 1024 * 1024;

function createGuestChatStore({
  now = () => Date.now(),
  ttlMs = DEFAULT_TTL_MS,
  maxSessions = 200,
  maxMessages = MAX_MESSAGES,
  maxTotalMessageBytes = MAX_TOTAL_MESSAGE_BYTES,
  startSweeper = true,
} = {}) {
  const sessions = new Map();
  const createAttempts = new Map();
  const createReplay = new Map();
  let sweeper = null;
  let totalMessageBytes = 0;

  function removeSession(id) {
    const session = sessions.get(id);
    if (!session) return;
    totalMessageBytes -= session.messageBytes;
    sessions.delete(id);
  }

  function ensureSweeper() {
    if (!startSweeper || sweeper) return;
    sweeper = setInterval(sweep, 30_000);
    sweeper.unref?.();
  }

  function cleanRateLimit(map, key, durationMs) {
    const cutoff = now() - durationMs;
    const recent = (map.get(key) || []).filter((time) => time > cutoff);
    map.set(key, recent);
    return recent;
  }

  function publicSession(session) {
    const lastMessage = session.messages.at(-1);
    return {
      id: session.id,
      displayName: session.displayName,
      subject: session.subject,
      status: session.status,
      createdAt: new Date(session.createdAt).toISOString(),
      lastMessageAt: new Date(session.lastMessageAt).toISOString(),
      lastMessage: lastMessage?.body || '',
      unreadCount: session.messages.filter((message) => message.senderRole === 'guest' && message.id > session.lastStaffReadId).length,
    };
  }

  function sweep() {
    const cutoff = now() - ttlMs;
    for (const [id, session] of sessions) {
      if (session.lastSeenAt <= cutoff) removeSession(id);
    }
    for (const [key, replay] of createReplay) {
      if (replay.expiresAt <= now() || !sessions.has(replay.sessionId)) createReplay.delete(key);
    }
    for (const [key, attempts] of createAttempts) {
      if (!attempts.some((time) => time > now() - 3_600_000)) createAttempts.delete(key);
    }
    return sessions.size;
  }

  function getAuthorized(sessionId, token) {
    sweep();
    const session = sessions.get(sessionId);
    if (!session || typeof token !== 'string') return null;
    const supplied = crypto.createHash('sha256').update(token).digest();
    if (!crypto.timingSafeEqual(session.tokenHash, supplied)) return null;
    return session;
  }

  function create({ displayName, subject, body, ip = 'unknown', idempotencyKey }) {
    sweep();
    ensureSweeper();
    const replayKey = `${ip}:${idempotencyKey}`;
    const replay = createReplay.get(replayKey);
    if (replay && replay.expiresAt > now() && sessions.has(replay.sessionId)) {
      const session = sessions.get(replay.sessionId);
      const token = crypto.randomBytes(32).toString('base64url');
      session.tokenHash = crypto.createHash('sha256').update(token).digest();
      session.lastSeenAt = now();
      return { session: publicSession(session), token, replayed: true };
    }
    const attempts = cleanRateLimit(createAttempts, ip, 3_600_000);
    if (attempts.length >= 10) return { error: 'GUEST_CHAT_RATE_LIMITED' };
    const initialMessageBytes = Buffer.byteLength(body, 'utf8');
    if (sessions.size >= maxSessions || totalMessageBytes + initialMessageBytes > maxTotalMessageBytes) {
      return { error: 'GUEST_CHAT_CAPACITY' };
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const timestamp = now();
    const session = {
      id: crypto.randomUUID(),
      tokenHash: crypto.createHash('sha256').update(token).digest(),
      displayName,
      subject,
      status: 'open',
      createdAt: timestamp,
      lastSeenAt: timestamp,
      lastMessageAt: timestamp,
      lastStaffReadId: 0,
      messageBytes: initialMessageBytes,
      messages: [{ id: 1, senderRole: 'guest', senderName: displayName, body, createdAt: timestamp, idempotencyKey }],
      messageAttempts: [],
    };
    sessions.set(session.id, session);
    totalMessageBytes += initialMessageBytes;
    attempts.push(timestamp);
    createAttempts.set(ip, attempts);
    createReplay.set(replayKey, { sessionId: session.id, expiresAt: timestamp + 600_000 });
    return { session: publicSession(session), token, replayed: false };
  }

  function heartbeat(sessionId, token) {
    const session = getAuthorized(sessionId, token);
    if (!session) return null;
    session.lastSeenAt = now();
    return publicSession(session);
  }

  function get(sessionId, token) {
    const session = getAuthorized(sessionId, token);
    if (!session) return null;
    return { conversation: publicSession(session), messages: session.messages.map((message) => ({
      id: String(message.id), senderRole: message.senderRole, senderName: message.senderName,
      body: message.body, createdAt: new Date(message.createdAt).toISOString(),
    })) };
  }

  function getAdmin(sessionId) {
    sweep();
    const session = sessions.get(sessionId);
    if (!session) return null;
    session.lastStaffReadId = session.messages.at(-1)?.id || session.lastStaffReadId;
    return { conversation: publicSession(session), messages: session.messages.map((message) => ({
      id: String(message.id), senderRole: message.senderRole, senderName: message.senderName,
      body: message.body, createdAt: new Date(message.createdAt).toISOString(),
    })) };
  }

  function append(session, senderRole, senderName, body, idempotencyKey) {
    const replay = session.messages.find((message) => message.senderRole === senderRole && message.idempotencyKey === idempotencyKey);
    if (replay) return { messageId: String(replay.id), replayed: true };
    if (session.status !== 'open') return { error: 'SUPPORT_CONVERSATION_CLOSED' };
    if (session.messages.length >= maxMessages) return { error: 'GUEST_CHAT_MESSAGE_LIMIT' };
    const timestamp = now();
    const messageBytes = Buffer.byteLength(body, 'utf8');
    if (totalMessageBytes + messageBytes > maxTotalMessageBytes) return { error: 'GUEST_CHAT_CAPACITY' };
    if (senderRole === 'guest') {
      session.messageAttempts = session.messageAttempts.filter((time) => time > timestamp - 60_000);
      if (session.messageAttempts.length >= 30) return { error: 'GUEST_CHAT_RATE_LIMITED' };
      session.messageAttempts.push(timestamp);
      session.lastSeenAt = timestamp;
    }
    const message = { id: (session.messages.at(-1)?.id || 0) + 1, senderRole, senderName, body, createdAt: timestamp, idempotencyKey };
    session.messages.push(message);
    session.messageBytes += messageBytes;
    totalMessageBytes += messageBytes;
    session.lastMessageAt = timestamp;
    return { messageId: String(message.id), replayed: false };
  }

  function addGuestMessage(sessionId, token, body, idempotencyKey) {
    const session = getAuthorized(sessionId, token);
    if (!session) return null;
    return append(session, 'guest', session.displayName, body, idempotencyKey);
  }

  function listAdmin({ status } = {}) {
    sweep();
    return [...sessions.values()]
      .filter((session) => !status || session.status === status)
      .sort((left, right) => right.lastMessageAt - left.lastMessageAt)
      .map(publicSession);
  }

  function addStaffMessage(sessionId, senderName, body, idempotencyKey) {
    sweep();
    const session = sessions.get(sessionId);
    if (!session) return null;
    return append(session, 'staff', senderName, body, idempotencyKey);
  }

  function updateStatus(sessionId, status) {
    sweep();
    const session = sessions.get(sessionId);
    if (!session) return null;
    session.status = status;
    return publicSession(session);
  }

  return { addGuestMessage, addStaffMessage, create, get, getAdmin, heartbeat, listAdmin, sweep, updateStatus };
}

const guestChatStore = createGuestChatStore();

module.exports = { createGuestChatStore, guestChatStore };
