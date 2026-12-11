const { z } = require('zod');

const idSchema = z.string().regex(/^[1-9]\d{0,19}$/);
const serialSchema = z.string().trim().min(4).max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/)
  .transform((value) => value.toUpperCase());

const warrantyLookupSchema = z.object({ serialNumber: serialSchema }).strict();
const orderIdParamsSchema = z.object({ orderId: idSchema }).strict();
const assignSerialsSchema = z.object({
  assignments: z.array(z.object({
    orderItemId: idSchema,
    serialNumbers: z.array(serialSchema).min(1).max(100),
  }).strict()).min(1).max(100),
}).strict().superRefine(({ assignments }, context) => {
  const ids = assignments.map((item) => item.orderItemId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: 'custom', path: ['assignments'], message: 'Mỗi dòng sản phẩm chỉ được gửi một lần.' });
  }
  const serials = assignments.flatMap((item) => item.serialNumbers);
  if (new Set(serials).size !== serials.length) {
    context.addIssue({ code: 'custom', path: ['assignments'], message: 'Mã Serial/IMEI không được trùng nhau.' });
  }
});

module.exports = { assignSerialsSchema, orderIdParamsSchema, warrantyLookupSchema };
