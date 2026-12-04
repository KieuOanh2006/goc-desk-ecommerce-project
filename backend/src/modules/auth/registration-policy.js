const { createApiError } = require('../../middlewares/error-handler');

function isPublicRegistrationEnabled() {
  return String(process.env.PUBLIC_REGISTRATION_ENABLED ?? '').trim().toLowerCase() !== 'false';
}

function requirePublicRegistration(req, res, next) {
  if (!isPublicRegistrationEnabled()) {
    return next(createApiError(503, 'PUBLIC_REGISTRATION_DISABLED',
      'Đăng ký tài khoản và gửi lại email xác minh tạm thời chưa khả dụng. Tài khoản đã có vẫn có thể đăng nhập.'));
  }
  return next();
}

module.exports = { isPublicRegistrationEnabled, requirePublicRegistration };
