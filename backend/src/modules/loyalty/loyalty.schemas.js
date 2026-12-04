const { z } = require('zod');
const loyaltyIdSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const tierCodeSchema = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/).transform((value) => value.toUpperCase());
const tierNameSchema = z.string().trim().min(1).max(80);
const tierDescriptionSchema = z.string().trim().max(500).nullable();
const tierRankSchema = z.number().int().min(1).max(65535);
const tierThresholdSchema = z.number().int().min(0).max(9999999999).nullable();
const tierBenefitsSchema = z.unknown().nullable();
const tierCreateSchema = z.object({
  code: tierCodeSchema,
  name: tierNameSchema,
  description: tierDescriptionSchema.optional().default(null),
  tierRank: tierRankSchema,
  qualifyingSpendThreshold: tierThresholdSchema.optional().default(null),
  benefits: tierBenefitsSchema.optional().default(null),
  isActive: z.boolean().optional().default(true),
}).strict();
const tierUpdateSchema = z.object({
  name: tierNameSchema.optional(),
  description: tierDescriptionSchema.optional(),
  tierRank: tierRankSchema.optional(),
  qualifyingSpendThreshold: tierThresholdSchema.optional(),
  benefits: tierBenefitsSchema.optional(),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Cần gửi ít nhất một trường để cập nhật.');
const redeemSchema = z.object({ rewardId: loyaltyIdSchema }).strict();
const redemptionStatusQuerySchema = z.object({ status: z.enum(['pending', 'fulfilled']).optional() }).strict();
const fulfillmentSchema = z.object({ status: z.literal('fulfilled') }).strict();
const redemptionIdParamsSchema = z.object({ id: loyaltyIdSchema }).strict();
const tierIdParamsSchema = z.object({ id: loyaltyIdSchema }).strict();
const loyaltyRuleCodeSchema = z.enum(['order_earn_rate', 'point_discount_value', 'redemption_cap', 'review_bonus']);
const loyaltyRuleParamsRouteSchema = z.object({ code: loyaltyRuleCodeSchema }).strict();
const loyaltyRuleBodySchemas = {
  order_earn_rate: z.object({
    parameters: z.object({ spendPerPoint: z.number().int().positive().max(1000000000) }).strict(),
  }).strict(),
  point_discount_value: z.object({
    parameters: z.object({ discountPerPoint: z.number().int().positive().max(1000000) }).strict(),
  }).strict(),
  redemption_cap: z.object({
    parameters: z.object({ percent: z.number().int().min(1).max(100) }).strict(),
  }).strict(),
  review_bonus: z.object({
    parameters: z.object({ points: z.number().int().min(0).max(10000) }).strict(),
    isActive: z.boolean().optional(),
  }).strict(),
};

module.exports = {
  loyaltyIdSchema,
  tierCreateSchema,
  tierIdParamsSchema,
  tierUpdateSchema,
  fulfillmentSchema,
  loyaltyRuleCodeSchema,
  redemptionIdParamsSchema,
  redemptionStatusQuerySchema,
  loyaltyRuleParamsRouteSchema,
  loyaltyRuleBodySchemas,
  redeemSchema,
};
