const { z } = require('zod');
const { addressSchema } = require('../users/user.schemas');

const idSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const checkoutAddressSchema = addressSchema.omit({ isDefault: true }).strict();
const voucherCodeSchema = z.string().trim().min(1).max(60);
const idempotencyKeySchema = z.string().trim().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/);
const checkoutQuoteIdSchema = z.string().uuid();
const orderQuoteSchema = z.object({
  shippingRateId: idSchema,
  paymentMethod: z.enum(['cash_on_delivery', 'vnpay']).default('cash_on_delivery'),
  voucherCode: voucherCodeSchema.optional(),
  pointsToRedeem: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
}).strict();
const createOrderSchema = orderQuoteSchema.extend({
  quoteId: checkoutQuoteIdSchema,
  idempotencyKey: idempotencyKeySchema,
  address: checkoutAddressSchema,
  customerNote: z.string().trim().max(1000).optional(),
}).strict();
const orderIdParamsSchema = z.object({ orderId: idSchema }).strict();
const orderStatusSchema = z.object({
  status: z.enum(['confirmed', 'preparing', 'shipped', 'delivered', 'cancelled']),
  note: z.string().trim().max(500).optional(),
}).strict();

module.exports = { createOrderSchema, idempotencyKeySchema, orderIdParamsSchema, orderQuoteSchema, orderStatusSchema };
