const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const idempotencyKeySchema = z.string().uuid();
const messageSchema = z.object({
  body: z.string().trim().min(1).max(3000),
  idempotencyKey: idempotencyKeySchema,
}).strict();
const conversationCreateSchema = z.object({
  subject: z.string().trim().min(1).max(160),
  orderId: idSchema.optional(),
  body: z.string().trim().min(1).max(3000),
  idempotencyKey: idempotencyKeySchema,
}).strict();
const conversationIdParamsSchema = z.object({ conversationId: idSchema }).strict();
const conversationStatusSchema = z.object({
  status: z.enum(['open', 'closed']).optional(),
  assignedToUserId: idSchema.nullable().optional(),
}).strict().refine((value) => value.status !== undefined || value.assignedToUserId !== undefined);
const listConversationsQuerySchema = z.object({
  status: z.enum(['open', 'closed']).optional(),
  beforeId: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();
const listMessagesQuerySchema = z.object({
  beforeId: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

module.exports = {
  conversationCreateSchema,
  conversationIdParamsSchema,
  conversationStatusSchema,
  idempotencyKeySchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  messageSchema,
};
