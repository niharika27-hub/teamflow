// Runs before every test file: test-only configuration (never real secrets).
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret';
process.env.BCRYPT_ROUNDS = '4';
process.env.BILLING_SIMULATION = 'true';
process.env.BILLING_PROVIDER = 'auto';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
process.env.STRIPE_SECRET_KEY = '';
[
  'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID', 'PAYPAL_ENV',
  'PAYPAL_CURRENCY', 'PAYPAL_PRO_PRICE', 'PAYPAL_BUSINESS_PRICE',
].forEach((key) => { delete process.env[key]; });
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.UPLOAD_DIR = new URL('../uploads-test', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
