const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const idempotencyKeySchema = z.string().uuid();
const createSupportRequestSchema = z.object({
  contactName: z.string().trim().min(1).max(120),
  contactEmail: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  contactPhone: z.string().trim().max(30).optional().transform((value) => value || undefined),
  reference: z.string().trim().max(64).optional().transform((value) => value || undefined),
  message: z.string().trim().min(10).max(3000),
  privacyConsent: z.literal(true),
  idempotencyKey: idempotencyKeySchema,
}).strict();
const listSupportRequestsQuerySchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();
const supportRequestIdParamsSchema = z.object({ requestId: idSchema }).strict();
const updateSupportRequestSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  adminResponse: z.string().trim().min(1).max(3000).nullable().optional(),
  assignedToUserId: idSchema.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

module.exports = {
  createSupportRequestSchema,
  listSupportRequestsQuerySchema,
  supportRequestIdParamsSchema,
  updateSupportRequestSchema,
};
