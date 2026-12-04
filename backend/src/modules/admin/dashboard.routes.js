const express = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const { createDashboardModel } = require('./dashboard.model');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const rangeSchema = z.object({ from: dateSchema, to: dateSchema }).strict()
  .refine(({ from, to }) => from <= to, { message: 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.' })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) <= 366 * 86_400_000, { message: 'Khoảng ngày không được vượt quá 367 ngày.' });

function createDashboardRouter({ model = createDashboardModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('admin'));
  router.get('/', validate({ query: rangeSchema }), async (req, res, next) => {
    try { return res.json({ success: true, data: { dashboard: await model.overview(req.validated.query.from, req.validated.query.to) } }); }
    catch (error) { return next(error); }
  });
  return router;
}

module.exports = { createDashboardRouter, rangeSchema };
