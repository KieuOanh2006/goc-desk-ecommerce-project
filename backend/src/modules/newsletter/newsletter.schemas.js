const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9]\d{0,19}$/);
const tokenSchema = z.string().trim().min(32).max(128).regex(/^[A-Za-z0-9_-]+$/);
const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const subscribeSchema = z.object({ email: emailSchema, consent: z.literal(true) }).strict();
const tokenActionSchema = z.object({ token: tokenSchema }).strict();
const campaignSchema = z.object({
  subject: z.string().trim().min(1).max(180).regex(/^[^\r\n]+$/),
  body: z.string().trim().min(10).max(50000),
}).strict();
const campaignIdParamsSchema = z.object({ campaignId: idSchema }).strict();
const testCampaignSchema = z.object({ email: emailSchema }).strict();
const subscriptionListSchema = z.object({
  status: z.enum(['pending', 'subscribed', 'unsubscribed', 'unverified']).optional(),
  q: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

module.exports = {
  campaignIdParamsSchema, campaignSchema, subscriptionListSchema, subscribeSchema,
  testCampaignSchema, tokenActionSchema,
};
