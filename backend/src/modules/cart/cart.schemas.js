const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const quantitySchema = z.number().int().min(1).max(99);
const addCartItemSchema = z.object({
  variantId: idSchema,
  quantity: quantitySchema,
}).strict();
const mergeCartSchema = z.object({
  items: z.array(addCartItemSchema).max(100),
}).strict();
const cartItemParamsSchema = z.object({ variantId: idSchema }).strict();
const cartVoucherPreviewSchema = z.object({ voucherCode: z.string().trim().min(1).max(60) }).strict();
const updateCartItemSchema = z.object({ quantity: quantitySchema }).strict();

module.exports = { addCartItemSchema, cartItemParamsSchema, cartVoucherPreviewSchema, mergeCartSchema, updateCartItemSchema };
