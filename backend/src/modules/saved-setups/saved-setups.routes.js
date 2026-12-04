const express = require('express');
const validate = require('../../middlewares/validate');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const requireTrustedOrigin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createSavedSetupsModel } = require('./saved-setups.model');
const { setupIdParamsSchema, setupInputSchema } = require('./saved-setups.schemas');

function createSavedSetupsRouter({ model = createSavedSetupsModel(), authenticate = requireAuthSession } = {}) {
  const router = express.Router();
  router.use(authenticate, authorizeRoles('member'));

  function sendModelError(error, next) {
    if (error.error === 'MEMBER_NOT_FOUND') return next(createApiError(404, 'MEMBER_NOT_FOUND', 'Không tìm thấy tài khoản thành viên.'));
    if (error.error === 'STUDIO_ROOM_UNAVAILABLE') return next(createApiError(409, 'STUDIO_ROOM_UNAVAILABLE', 'Phòng thiết kế hiện không khả dụng.'));
    if (error.error === 'STUDIO_PRODUCT_UNAVAILABLE') return next(createApiError(409, 'STUDIO_PRODUCT_UNAVAILABLE', 'Một sản phẩm trong bố cục không còn khả dụng.', {
      productSlug: error.productSlug, variantId: error.variantId,
    }));
    if (error.error === 'STUDIO_SETUP_NOT_FOUND') return next(createApiError(404, 'STUDIO_SETUP_NOT_FOUND', 'Không tìm thấy bản thiết kế.'));
    return false;
  }

  router.get('/', async (req, res, next) => {
    try { return res.json({ success: true, data: { setups: await model.list(req.auth.user.id) } }); }
    catch (error) { return next(error); }
  });
  router.post('/', requireTrustedOrigin, validate({ body: setupInputSchema }), async (req, res, next) => {
    try {
      const setup = await model.create(req.auth.user.id, req.validated.body);
      if (setup.error) return sendModelError(setup, next);
      return res.status(201).json({ success: true, data: { setup } });
    } catch (error) { return next(error); }
  });
  router.get('/:setupId', validate({ params: setupIdParamsSchema }), async (req, res, next) => {
    try {
      const setup = await model.find(req.auth.user.id, req.validated.params.setupId);
      if (!setup) return next(createApiError(404, 'STUDIO_SETUP_NOT_FOUND', 'Không tìm thấy bản thiết kế.'));
      return res.json({ success: true, data: { setup } });
    } catch (error) { return next(error); }
  });
  router.put('/:setupId', requireTrustedOrigin, validate({ params: setupIdParamsSchema, body: setupInputSchema }), async (req, res, next) => {
    try {
      const setup = await model.update(req.auth.user.id, req.validated.params.setupId, req.validated.body);
      if (setup.error) return sendModelError(setup, next);
      return res.json({ success: true, data: { setup } });
    } catch (error) { return next(error); }
  });
  router.delete('/:setupId', requireTrustedOrigin, validate({ params: setupIdParamsSchema }), async (req, res, next) => {
    try {
      const setup = await model.remove(req.auth.user.id, req.validated.params.setupId);
      if (!setup) return next(createApiError(404, 'STUDIO_SETUP_NOT_FOUND', 'Không tìm thấy bản thiết kế.'));
      return res.json({ success: true, data: { setup } });
    } catch (error) { return next(error); }
  });
  return router;
}

const router = createSavedSetupsRouter();
router.createSavedSetupsRouter = createSavedSetupsRouter;
module.exports = router;
