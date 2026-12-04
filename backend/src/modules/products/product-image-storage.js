const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const multer = require('multer');
const sharp = require('sharp');
const { createApiError } = require('../../middlewares/error-handler');

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

function getProductImageDirectory() {
  if (process.env.UPLOAD_DIR) return path.resolve(process.env.UPLOAD_DIR);
  if (process.env.RAILWAY_VOLUME_MOUNT_PATH) return path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH, 'uploads');
  return path.resolve(__dirname, '../../../data/uploads');
}

const storage = multer.memoryStorage();
const imageUpload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 3, parts: 4 },
  fileFilter(_req, file, callback) {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.mimetype)) {
      return callback(createApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Chỉ nhận ảnh JPEG, PNG, WebP hoặc AVIF.'));
    }
    callback(null, true);
  },
});

function uploadProductImage(req, res, next) {
  imageUpload.single('image')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return next(createApiError(413, 'IMAGE_TOO_LARGE', 'Ảnh tải lên tối đa 5 MB.'));
    }
    if (error instanceof multer.MulterError) {
      return next(createApiError(400, 'INVALID_IMAGE_UPLOAD', 'Yêu cầu tải lên một ảnh hợp lệ.'));
    }
    next(error);
  });
}

async function saveProductImage(file) {
  if (!file?.buffer) throw createApiError(400, 'IMAGE_REQUIRED', 'Hãy chọn ảnh sản phẩm.');
  let buffer;
  try {
    buffer = await sharp(file.buffer, { limitInputPixels: MAX_IMAGE_PIXELS })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
  } catch {
    throw createApiError(400, 'INVALID_IMAGE', 'Tệp không phải ảnh hợp lệ hoặc ảnh bị hỏng.');
  }
  const filename = `${crypto.randomUUID()}.webp`;
  const directory = getProductImageDirectory();
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, filename), buffer, { flag: 'wx' });
  return { url: `/uploads/${filename}`, path: path.join(directory, filename) };
}

async function removeStoredProductImage(imageUrl) {
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith('/uploads/')) return;
  const filename = imageUrl.slice('/uploads/'.length);
  if (!/^[0-9a-f-]{36}\.webp$/i.test(filename)) return;
  const target = path.join(getProductImageDirectory(), filename);
  try { await fs.unlink(target); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

module.exports = {
  MAX_UPLOAD_BYTES,
  getProductImageDirectory,
  removeStoredProductImage,
  saveProductImage,
  uploadProductImage,
};
