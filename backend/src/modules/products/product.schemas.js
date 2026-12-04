const { z } = require('zod');

const idSchema = z.string()
  .regex(/^[1-9]\d{0,19}$/, 'ID phải là số nguyên dương.')
  .refine((value) => BigInt(value) <= 18446744073709551615n, 'ID vượt giới hạn BIGINT UNSIGNED.');

function isSafeProductImageUrl(value) {
  if (/^https:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  }

  return /^(?:\/?images\/)[^?#\\\u0000-\u001f]+$/u.test(value)
    && !value.split('/').includes('..');
}

const productImageUrlSchema = z.string().trim().min(1).max(1000)
  .refine(isSafeProductImageUrl, 'Ảnh phải là HTTPS hoặc asset trong thư mục images/.');

const adminProductParamsSchema = z.object({ productId: idSchema }).strict();

module.exports = { adminProductParamsSchema, productImageUrlSchema };
