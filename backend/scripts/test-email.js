const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env'), quiet: true });

const {
  createTransport,
  deliverEmail,
  getMailConfiguration,
} = require('../src/modules/auth/email.service');

const SAFE_SMTP_CODES = new Set([
  'EAUTH', 'ECONNECTION', 'ECONNREFUSED', 'ECONNRESET', 'EDNS', 'ESOCKET', 'ETIMEDOUT',
]);

async function main() {
  let configuration;
  try {
    configuration = getMailConfiguration();
  } catch (error) {
    const missing = Array.isArray(error.missing) ? error.missing : [];
    process.stderr.write('Email configuration is incomplete or invalid.');
    if (missing.length) process.stderr.write(` Check: ${missing.join(', ')}.`);
    process.stderr.write('\nSet the required values in backend/.env.\n');
    process.exitCode = 1;
    return;
  }

  const toArgument = process.argv.slice(2).find((argument) => argument.startsWith('--to='));
  const unknownArguments = process.argv.slice(2).filter((argument) => !argument.startsWith('--to='));
  if (unknownArguments.length) {
    process.stderr.write('Usage: npm run email:test [-- --to=recipient@example.com]\n');
    process.exitCode = 1;
    return;
  }
  const recipient = toArgument?.slice('--to='.length).trim()
    || process.env.EMAIL_TEST_TO?.trim()
    || (configuration.provider === 'gmail_api' ? configuration.senderEmail
      : configuration.provider === 'smtp' ? configuration.username : '');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(recipient)) {
    process.stderr.write('Choose a valid recipient. Use --to=recipient@example.com or set EMAIL_TEST_TO.\n');
    process.exitCode = 1;
    return;
  }

  let transporter;
  try {
    if (configuration.provider === 'smtp') {
      transporter = createTransport(configuration);
      await transporter.verify();
      process.stdout.write('SMTP connection and authentication verified.\n');
    }

    await deliverEmail(configuration, {
      from: configuration.from,
      to: recipient,
      subject: '[Góc Desk] Kiểm tra cấu hình email',
      text: 'Đây là email kiểm tra cấu hình hệ thống Góc Desk, không phải email xác minh tài khoản.',
    });
    process.stdout.write(`Test email sent with ${configuration.provider} to the selected recipient. Check its inbox and spam folder.\n`);
  } catch (error) {
    const code = SAFE_SMTP_CODES.has(error?.code) ? error.code
      : /^GMAIL_API_[A-Z_]+$/.test(error?.code || '') ? error.code
        : configuration.provider === 'resend' ? 'RESEND_TEST_FAILED'
          : 'EMAIL_TEST_FAILED';
    process.stderr.write(`Email test failed (${code}). Check provider settings, authorization, network access, sender settings, and service sending limits. Credentials and provider response details were not printed.\n`);
    process.exitCode = 1;
  } finally {
    transporter?.close();
  }
}

main().catch(() => {
  process.stderr.write('SMTP test failed (SMTP_TEST_FAILED). Check the local configuration and try again.\n');
  process.exitCode = 1;
});
