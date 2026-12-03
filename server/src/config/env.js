import dotenv from 'dotenv';
dotenv.config({ quiet: true });

// Required variables are validated at startup (fail fast).
const required = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

export function validateEnv() {
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  if (process.env.NODE_ENV === 'production' && process.env.BILLING_SIMULATION === 'true') {
    throw new Error('BILLING_SIMULATION must be false in production');
  }
}

const num = (v, d) => (v === undefined || v === '' ? d : Number(v));

// Getters so tests can change process.env at runtime.
export const env = {
  get nodeEnv() { return process.env.NODE_ENV || 'development'; },
  get isProd() { return process.env.NODE_ENV === 'production'; },
  get isTest() { return process.env.NODE_ENV === 'test'; },
  get port() { return num(process.env.PORT, 5000); },
  get mongoUri() { return process.env.MONGODB_URI; },
  get clientUrl() { return process.env.CLIENT_URL || 'http://localhost:5173'; },
  get accessSecret() { return process.env.JWT_ACCESS_SECRET; },
  get refreshSecret() { return process.env.JWT_REFRESH_SECRET; },
  get accessExpiry() { return process.env.JWT_ACCESS_EXPIRY || '15m'; },
  get refreshDays() { return num(process.env.REFRESH_DAYS, 7); },
  get smtp() {
    return {
      host: process.env.SMTP_HOST,
      port: num(process.env.SMTP_PORT, 587),
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      from: process.env.SMTP_FROM || process.env.SMTP_USER || 'TeamFlow <no-reply@teamflow.local>',
    };
  },
  get stripe() {
    return {
      secretKey: process.env.STRIPE_SECRET_KEY,
      webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
      prices: { pro: process.env.STRIPE_PRO_PRICE_ID, business: process.env.STRIPE_BUSINESS_PRICE_ID },
    };
  },
  get paypal() {
    return {
      clientId: process.env.PAYPAL_CLIENT_ID,
      clientSecret: process.env.PAYPAL_CLIENT_SECRET,
      webhookId: process.env.PAYPAL_WEBHOOK_ID,
      environment: process.env.PAYPAL_ENV || 'sandbox',
      currency: process.env.PAYPAL_CURRENCY || 'USD',
      prices: {
        pro: process.env.PAYPAL_PRO_PRICE || '5.99',
        business: process.env.PAYPAL_BUSINESS_PRICE || '11.99',
      },
    };
  },
  get billingProvider() { return process.env.BILLING_PROVIDER || 'auto'; },
  // The simulator can never be enabled in production.
  get billingSimulation() { return process.env.BILLING_SIMULATION === 'true' && !this.isProd; },
  get trialDays() { return num(process.env.TRIAL_DAYS, 14); },
  get sentryDsn() { return process.env.SENTRY_DSN; },
  get metricsToken() { return process.env.METRICS_TOKEN; },
  get logLevel() { return process.env.LOG_LEVEL || (this.isTest ? 'silent' : 'info'); },
};
