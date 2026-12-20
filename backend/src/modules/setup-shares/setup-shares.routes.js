const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { requireAuthSession } = require('../../middlewares/auth-session');
const { authorizeRoles } = require('../../middlewares/authorization');
const origin = require('../../middlewares/require-trusted-origin');
const { createApiError } = require('../../middlewares/error-handler');
const { createLoginRateLimiter } = require('../auth/login-rate-limit');
const { createSetupSharesModel } = require('./setup-shares.model');
const id = z.string().regex(/^[1-9][0-9]{0,19}$/);
const publicId = z.string().uuid();
const sceneId = z.enum(['bedroom','window','balcony']);
const pagination = z.object({ limit: z.coerce.number().int().min(1).max(30).default(6), cursor: id.optional(), status: z.enum(['published','hidden','withdrawn']).optional() });
const publishSchema = z.object({ setupId: id, sceneId, fingerprint: z.string().regex(/^[a-f0-9]{64}$/), title: z.string().trim().min(1).max(140), description: z.string().trim().max(1000).default(''), acceptedRules: z.literal('true') }).strict();
const moderationSchema = z.object({ action: z.enum(['hide','restore']), reason: z.string().trim().max(1000).optional() }).strict().refine(v => v.action !== 'hide' || Boolean(v.reason), { message: 'Vui lòng nhập lý do ẩn bài.' });
const uploadDir = process.env.SETUP_SHARE_UPLOAD_DIR || path.resolve(__dirname, '../../../data/setup-shares');
async function saveImage(file, directory = uploadDir) {
  if (!file) throw createApiError(400, 'SETUP_IMAGE_REQUIRED', 'Vui lòng chọn ảnh xem trước.');
  if (file.size > 2 * 1024 * 1024) throw createApiError(413, 'SETUP_IMAGE_TOO_LARGE', 'Ảnh xem trước không được vượt quá 2 MB.');
  let output;
  try {
    const image = sharp(file.buffer, { limitInputPixels: 20000000, animated: false });
    const metadata = await image.metadata();
    if (!['png','jpeg','webp'].includes(metadata.format) || (metadata.pages || 1) > 1) throw new Error('format');
    output = await image.rotate().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  } catch { throw createApiError(400, 'SETUP_IMAGE_INVALID', 'Vui lòng chọn ảnh PNG, JPEG hoặc WebP hợp lệ.'); }
  await fs.mkdir(directory, { recursive: true }); const name = randomUUID() + '.webp';
  await fs.writeFile(path.join(directory,name), output, { flag: 'wx' }); return name;
}
function createSetupSharesRouter({ model = createSetupSharesModel(), authenticate = requireAuthSession, directory = uploadDir, limiter = createLoginRateLimiter({ maxRequests: 40 }) } = {}) {
  const router = express.Router(); const member = [authenticate, authorizeRoles('member')]; const admin = [authenticate, authorizeRoles('admin')];
  const limitWrites = (req, res, next) => limiter(req, res, error => next(error?.code === 'LOGIN_RATE_LIMITED' ? createApiError(429, 'SETUP_SHARE_RATE_LIMITED', 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.') : error));
  const write = [origin, limitWrites];
  router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 7, fieldSize: 5000 } }).single('image');
  const wrap = fn => async (req,res,next) => { try { await fn(req,res); } catch (error) { if (error instanceof z.ZodError) return next(createApiError(400,'VALIDATION_ERROR','Dữ liệu yêu cầu không hợp lệ.',error.issues)); return next(error); } };
  const send = (res,data,status=200) => res.status(status).json({ success: true,data });
  async function image(res, filename) { res.set('Cache-Control','private, no-store'); res.type('webp'); await new Promise((resolve,reject) => res.sendFile(path.join(directory, path.basename(filename)), error => error ? reject(error) : resolve())); }
  router.get('/studio/setups/:id/share-source', ...member, wrap(async (req,res) => send(res,{ source: await model.source(req.auth.user.id,id.parse(req.params.id),sceneId.parse(req.query.sceneId)) })));
  router.get('/setup-shares', wrap(async (req,res) => { const query = pagination.parse(req.query); delete query.status; send(res,await model.list(query)); }));
  router.post('/setup-shares', ...member, ...write, (req,res,next) => upload(req,res,error => error ? next(createApiError(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400,'SETUP_IMAGE_INVALID','Ảnh tải lên không hợp lệ hoặc vượt quá 2 MB.')) : next()), wrap(async (req,res) => {
    const input = publishSchema.parse(req.body); const filename = await saveImage(req.file,directory);
    try { const result = await model.publish(req.auth.user,input,filename); if (result.reused) await fs.unlink(path.join(directory,filename)); send(res,{ share: result.share },result.reused ? 200 : 201); }
    catch (error) { await fs.unlink(path.join(directory,filename)).catch(() => {}); throw error; }
  }));
  router.get('/setup-shares/:publicId/preview', wrap(async (req,res) => { const result = await model.find(publicId.parse(req.params.publicId)); await image(res,result.row.image_file); }));
  router.get('/setup-shares/:publicId/scene', wrap(async (req,res) => { const result = await model.find(publicId.parse(req.params.publicId)); send(res,{ snapshot: typeof result.row.snapshot === 'string' ? JSON.parse(result.row.snapshot) : result.row.snapshot }); }));
  router.get('/setup-shares/:publicId', wrap(async (req,res) => send(res,{ share: (await model.find(publicId.parse(req.params.publicId))).share })));
  router.put('/setup-shares/:publicId/rating', ...member, ...write, wrap(async (req,res) => { const input = z.object({ stars: z.number().int().min(1).max(5) }).strict().parse(req.body); send(res,await model.rate(publicId.parse(req.params.publicId),req.auth.user.id,input.stars)); }));
  router.get('/users/me/setup-shares', ...member, wrap(async (req,res) => send(res,await model.list({ ...pagination.parse(req.query),userId:req.auth.user.id }))));
  router.post('/users/me/setup-shares/:id/withdraw', ...member, ...write, wrap(async (req,res) => send(res,{ share: await model.change(id.parse(req.params.id),req.auth.user.id,'withdraw') })));
  router.get('/users/me/setup-share-ratings/:publicId', ...member, wrap(async (req,res) => send(res,{ rating: await model.rating(publicId.parse(req.params.publicId),req.auth.user.id) })));
  router.get('/admin/setup-shares', ...admin, wrap(async (req,res) => send(res,await model.list({ ...pagination.parse(req.query),admin:true }))));
  router.get('/admin/setup-shares/:id/preview', ...admin, wrap(async (req,res) => image(res,await model.preview(id.parse(req.params.id)))));
  router.patch('/admin/setup-shares/:id/moderation', ...admin, ...write, wrap(async (req,res) => { const input = moderationSchema.parse(req.body); send(res,{ share: await model.change(id.parse(req.params.id),req.auth.user.id,input.action,input.reason,true) }); }));
  return router;
}
module.exports = { createSetupSharesRouter, saveImage, publishSchema, moderationSchema };
