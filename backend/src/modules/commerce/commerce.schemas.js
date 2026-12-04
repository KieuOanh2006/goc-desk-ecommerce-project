const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const regionCodeSchema = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/).transform((value) => value.toUpperCase());
const localDateTimeSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Ngày giờ không hợp lệ.')
  .transform((value) => value.replace('T', ' ') + ':00');
const positiveMoneySchema = z.number().int().positive().max(9999999999);
const nonNegativeMoneySchema = z.number().int().min(0).max(9999999999);
const nullableLocalDateTime = localDateTimeSchema.nullable().optional();

const shippingRateCreateSchema = z.object({
  regionCode: regionCodeSchema,
  regionName: z.string().trim().min(1).max(120),
  shippingFee: nonNegativeMoneySchema,
  validFrom: nullableLocalDateTime,
  validUntil: nullableLocalDateTime,
}).strict().refine(
  (value) => !value.validFrom || !value.validUntil || value.validFrom < value.validUntil,
  'Ngày bắt đầu phải trước ngày kết thúc.',
);
const shippingRateUpdateSchema = z.object({
  regionName: z.string().trim().min(1).max(120).optional(),
  shippingFee: nonNegativeMoneySchema.optional(),
  validFrom: nullableLocalDateTime,
  validUntil: nullableLocalDateTime,
  isActive: z.boolean().optional(),
}).strict()
  .refine((value) => Object.keys(value).length > 0, 'Cần gửi ít nhất một trường để cập nhật.')
  .refine((value) => !value.validFrom || !value.validUntil || value.validFrom < value.validUntil, 'Ngày bắt đầu phải trước ngày kết thúc.');

const voucherCodeSchema = z.string().trim().min(1).max(60).regex(/^[A-Za-z0-9_-]+$/).transform((value) => value.toUpperCase());
const voucherFields = {
  name: z.string().trim().min(1).max(140),
  description: z.string().trim().max(500).nullable().optional(),
  discountType: z.enum(['fixed', 'percent']),
  discountValue: positiveMoneySchema,
  minimumOrderAmount: nonNegativeMoneySchema,
  maximumDiscountAmount: nonNegativeMoneySchema.nullable().optional(),
  validFrom: localDateTimeSchema,
  validUntil: localDateTimeSchema,
  totalUsageLimit: z.number().int().min(1).max(4294967295).nullable().optional(),
  perUserUsageLimit: z.number().int().min(1).max(65535).nullable().optional(),
  isPublic: z.boolean(),
};
const voucherCreateSchema = z.object({ code: voucherCodeSchema, ...voucherFields }).strict()
  .refine((value) => value.validFrom < value.validUntil, 'Ngày bắt đầu phải trước ngày kết thúc.')
  .refine((value) => value.discountType !== 'percent' || value.discountValue <= 100, 'Phần trăm giảm tối đa là 100%.');
const voucherUpdateSchema = z.object({
  name: voucherFields.name.optional(),
  description: voucherFields.description,
  discountType: voucherFields.discountType.optional(),
  discountValue: voucherFields.discountValue.optional(),
  minimumOrderAmount: voucherFields.minimumOrderAmount.optional(),
  maximumDiscountAmount: voucherFields.maximumDiscountAmount,
  validFrom: localDateTimeSchema.optional(),
  validUntil: localDateTimeSchema.optional(),
  totalUsageLimit: voucherFields.totalUsageLimit,
  perUserUsageLimit: voucherFields.perUserUsageLimit,
  isPublic: z.boolean().optional(),
  status: z.enum(['active', 'hidden']).optional(),
}).strict()
  .refine((value) => Object.keys(value).length > 0, 'Cần gửi ít nhất một trường để cập nhật.')
  .refine((value) => !value.validFrom || !value.validUntil || value.validFrom < value.validUntil, 'Ngày bắt đầu phải trước ngày kết thúc.')
  .refine((value) => value.discountType !== 'percent' || value.discountValue === undefined || value.discountValue <= 100, 'Phần trăm giảm tối đa là 100%.');

const rewardCreateSchema = z.object({
  name: z.string().trim().min(1).max(140),
  description: z.string().trim().max(500).nullable().optional(),
  type: z.enum(['gift', 'voucher']),
  pointsCost: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  voucherId: idSchema.nullable().optional(),
}).strict()
  .refine((value) => value.type !== 'voucher' || value.voucherId, 'Phần thưởng voucher cần chọn voucher.')
  .refine((value) => value.type !== 'gift' || !value.voucherId, 'Phần thưởng quà tặng không nhận voucher.');
const rewardUpdateSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  pointsCost: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Cần gửi ít nhất một trường để cập nhật.');

const idParamsSchema = z.object({ id: idSchema }).strict();

module.exports = {
  idParamsSchema,
  rewardCreateSchema,
  rewardUpdateSchema,
  shippingRateCreateSchema,
  shippingRateUpdateSchema,
  voucherCreateSchema,
  voucherUpdateSchema,
};
