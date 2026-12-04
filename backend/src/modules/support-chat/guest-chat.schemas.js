const { z } = require('zod');

const sessionIdSchema = z.string().uuid();
const sessionParamsSchema = z.object({ sessionId: sessionIdSchema }).strict();
const createSessionSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  subject: z.string().trim().min(3).max(160),
  body: z.string().trim().min(1).max(3000),
  idempotencyKey: z.string().uuid(),
}).strict();
const guestMessageSchema = z.object({ body: z.string().trim().min(1).max(3000), idempotencyKey: z.string().uuid() }).strict();
const adminSessionsQuerySchema = z.object({ status: z.enum(['open', 'closed']).optional() }).strict();
const sessionStatusSchema = z.object({ status: z.enum(['open', 'closed']) }).strict();

module.exports = { adminSessionsQuerySchema, createSessionSchema, guestMessageSchema, sessionParamsSchema, sessionStatusSchema };
