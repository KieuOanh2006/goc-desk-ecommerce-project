const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9][0-9]{0,19}$/);
const slugSchema = z.string().trim().min(1).max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const productParamsSchema = z.object({ productSlug: slugSchema }).strict();
const reviewInputSchema = z.object({
  orderItemId: idSchema,
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(160).optional(),
  comment: z.string().trim().max(3000).optional(),
}).strict();
const viewedProductSchema = z.object({ productSlug: slugSchema, variantId: idSchema.optional() }).strict();
const favoriteParamsSchema = z.object({ productSlug: slugSchema }).strict();
const reviewListQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
  beforeId: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();
const reviewIdParamsSchema = z.object({ reviewId: idSchema }).strict();
const moderateReviewSchema = z.object({
  moderationStatus: z.enum(['approved', 'rejected']),
  adminResponse: z.string().trim().max(3000).optional(),
  rejectionReason: z.string().trim().min(1).max(1000).optional(),
}).strict().refine((value) => value.moderationStatus !== 'rejected' || Boolean(value.rejectionReason), {
  message: 'Cần ghi lý do khi từ chối đánh giá.', path: ['rejectionReason'],
});

module.exports = {
  favoriteParamsSchema,
  moderateReviewSchema,
  productParamsSchema,
  reviewIdParamsSchema,
  reviewInputSchema,
  reviewListQuerySchema,
  slugSchema,
  viewedProductSchema,
};
