import { jest } from '@jest/globals';
import { api, auth, startDb, stopDb, resetDb, createUser, uniqueEmail, PASSWORD } from './helpers.js';
import { outbox } from '../src/services/emailService.js';
import { User, Session, AuthToken } from '../src/models/index.js';

jest.setTimeout(60000);
beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const reg = (o = {}) => ({ fullName: 'Ada Lovelace', email: uniqueEmail(), password: PASSWORD, confirmPassword: PASSWORD, ...o });

describe('registration', () => {
  it('registers a user and never exposes the password hash', async () => {
    const body = reg();
    const res = await api().post('/api/v1/auth/register').send(body).expect(201);
    expect(res.body.success).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    const stored = await User.findByEmail(body.email).select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/); // bcrypt
    expect(stored.isEmailVerified).toBe(false);
  });

  it('rejects duplicate registration with 409', async () => {
    const body = reg();
    await api().post('/api/v1/auth/register').send(body).expect(201);
    const res = await api().post('/api/v1/auth/register').send(body).expect(409);
    expect(res.body.code).toBe('EMAIL_TAKEN');
  });

  it('validates input (weak password, mismatch, bad email) with 422', async () => {
    const res = await api().post('/api/v1/auth/register').send({ fullName: 'A', email: 'nope', password: 'short', confirmPassword: 'x' }).expect(422);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    const fields = res.body.errors.map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['fullName', 'email', 'password', 'confirmPassword']));
  });

  it('blocks NoSQL operator injection in login', async () => {
    const u = await createUser();
    const res = await api().post('/api/v1/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
    expect([401, 422]).toContain(res.status);
    expect(u.email).toBeTruthy();
  });
});

describe('email verification & login', () => {
  it('allows password login before email verification and keeps verification tokens single use', async () => {
    const body = reg();
    await api().post('/api/v1/auth/register').send(body).expect(201);
    await api().post('/api/v1/auth/login').send({ email: body.email, password: PASSWORD }).expect(200);
    expect((await User.findByEmail(body.email)).isEmailVerified).toBe(false);

    const token = new URL(outbox.at(-1).link).searchParams.get('token');
    await api().post('/api/v1/auth/verify-email').send({ token }).expect(200);
    await api().post('/api/v1/auth/verify-email').send({ token }).expect(400); // already used
    await api().post('/api/v1/auth/login').send({ email: body.email, password: PASSWORD }).expect(200);
    expect((await User.findByEmail(body.email)).isEmailVerified).toBe(true);
  });

  it('returns 401 for invalid credentials without revealing which part was wrong', async () => {
    const u = await createUser();
    const wrongPw = await api().post('/api/v1/auth/login').send({ email: u.email, password: 'WrongPass123' }).expect(401);
    const unknown = await api().post('/api/v1/auth/login').send({ email: uniqueEmail('x'), password: 'WrongPass123' }).expect(401);
    expect(wrongPw.body.message).toBe(unknown.body.message);
  });

  it('sets an HttpOnly refresh cookie and keeps the access token out of cookies', async () => {
    const u = await createUser();
    const cookies = u.cookies.join(';');
    const refresh = u.cookies.find((c) => c.startsWith('tf_refresh='));
    expect(refresh).toMatch(/HttpOnly/);
    expect(refresh).toContain('Path=/api/v1/auth');
    expect(cookies).not.toContain(u.token);
  });
});

describe('protected routes & sessions', () => {
  it('rejects requests without or with a bad token', async () => {
    await api().get('/api/v1/auth/me').expect(401);
    await api().get('/api/v1/auth/me').set(auth('garbage')).expect(401);
  });

  it('returns the current user', async () => {
    const u = await createUser({ fullName: 'Grace Hopper' });
    const res = await api().get('/api/v1/auth/me').set(auth(u.token)).expect(200);
    expect(res.body.data.user.fullName).toBe('Grace Hopper');
  });

  it('refresh requires CSRF, rotates the token, and detects reuse', async () => {
    const u = await createUser();
    const cookieStr = u.cookies.map((c) => c.split(';')[0]).join('; ');
    const csrf = u.cookies.find((c) => c.startsWith('tf_csrf=')).split(';')[0].split('=')[1];

    await api().post('/api/v1/auth/refresh').set('Cookie', cookieStr).expect(403); // no CSRF header
    const ok = await api().post('/api/v1/auth/refresh').set('Cookie', cookieStr).set('X-CSRF-Token', csrf).expect(200);
    expect(ok.body.data.accessToken).toBeTruthy();

    // Re-using the old (rotated) refresh token is treated as theft: every session is revoked.
    await api().post('/api/v1/auth/refresh').set('Cookie', cookieStr).set('X-CSRF-Token', csrf).expect(401);
    const newCookies = ok.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ');
    const newCsrf = ok.headers['set-cookie'].find((c) => c.startsWith('tf_csrf=')).split(';')[0].split('=')[1];
    await api().post('/api/v1/auth/refresh').set('Cookie', newCookies).set('X-CSRF-Token', newCsrf).expect(401);
  });

  it('logout revokes the session', async () => {
    const u = await createUser();
    const cookieStr = u.cookies.map((c) => c.split(';')[0]).join('; ');
    const csrf = u.cookies.find((c) => c.startsWith('tf_csrf=')).split(';')[0].split('=')[1];
    await api().post('/api/v1/auth/logout').set('Cookie', cookieStr).set('X-CSRF-Token', csrf).expect(200);
    await api().post('/api/v1/auth/refresh').set('Cookie', cookieStr).set('X-CSRF-Token', csrf).expect(401);
  });

  it('lists and revokes sessions', async () => {
    const u = await createUser();
    const list = await api().get('/api/v1/auth/sessions').set(auth(u.token)).expect(200);
    expect(list.body.data.sessions.length).toBe(1);
    await api().delete(`/api/v1/auth/sessions/${list.body.data.sessions[0]._id}`).set(auth(u.token)).expect(200);
    expect((await Session.countDocuments({ revokedAt: null }))).toBe(0);
  });

  it('suspended users cannot use an existing token', async () => {
    const u = await createUser();
    await User.updateOne({ _id: u.user._id }, { isActive: false });
    const res = await api().get('/api/v1/auth/me').set(auth(u.token)).expect(403);
    expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('password reset & change', () => {
  it('forgot-password never reveals whether the email exists', async () => {
    const a = await api().post('/api/v1/auth/forgot-password').send({ email: uniqueEmail('ghost') }).expect(200);
    const u = await createUser();
    const b = await api().post('/api/v1/auth/forgot-password').send({ email: u.email }).expect(200);
    expect(a.body.message).toBe(b.body.message);
  });

  it('resets the password with a single-use token and revokes sessions', async () => {
    const u = await createUser();
    await api().post('/api/v1/auth/forgot-password').send({ email: u.email }).expect(200);
    const token = new URL(outbox.at(-1).link).searchParams.get('token');
    await api().post('/api/v1/auth/reset-password').send({ token, password: 'NewPassw0rd1', confirmPassword: 'NewPassw0rd1' }).expect(200);
    await api().post('/api/v1/auth/reset-password').send({ token, password: 'AnotherPass1', confirmPassword: 'AnotherPass1' }).expect(400);
    await api().post('/api/v1/auth/login').send({ email: u.email, password: PASSWORD }).expect(401);
    await api().post('/api/v1/auth/login').send({ email: u.email, password: 'NewPassw0rd1' }).expect(200);
  });

  it('changes password only with the correct current password', async () => {
    const u = await createUser();
    await api().patch('/api/v1/auth/change-password').set(auth(u.token)).send({ currentPassword: 'nope', newPassword: 'NewPassw0rd1' }).expect(400);
    await api().patch('/api/v1/auth/change-password').set(auth(u.token)).send({ currentPassword: PASSWORD, newPassword: 'NewPassw0rd1' }).expect(200);
    await api().post('/api/v1/auth/login').send({ email: u.email, password: 'NewPassw0rd1' }).expect(200);
  });
});

describe('email sign-in codes', () => {
  it('sends a generic response and signs in with a single-use OTP', async () => {
    const u = await createUser();
    const unknown = await api().post('/api/v1/auth/login/otp/request').send({ email: uniqueEmail('unknown') }).expect(200);
    const known = await api().post('/api/v1/auth/login/otp/request').send({ email: u.email }).expect(200);
    expect(known.body.message).toBe(unknown.body.message);

    const message = outbox.findLast((item) => item.subject === 'Your TeamFlow sign-in code');
    expect(message.to).toBe(u.email);
    const code = message.text.match(/\b\d{6}\b/)[0];
    const wrongCode = code === '000000' ? '000001' : '000000';
    await api().post('/api/v1/auth/login/otp/verify').send({ email: u.email, code: wrongCode }).expect(401);
    const loggedIn = await api().post('/api/v1/auth/login/otp/verify').send({ email: u.email, code }).expect(200);
    expect(loggedIn.body.data.accessToken).toBeTruthy();
    expect(loggedIn.headers['set-cookie'].some((cookie) => cookie.startsWith('tf_refresh=') && cookie.includes('HttpOnly'))).toBe(true);
    await api().post('/api/v1/auth/login/otp/verify').send({ email: u.email, code }).expect(401);
  });

  it('allows an unverified account to sign in with OTP and verifies its email', async () => {
    const body = reg();
    await api().post('/api/v1/auth/register').send(body).expect(201);
    expect((await User.findByEmail(body.email)).isEmailVerified).toBe(false);
    await api().post('/api/v1/auth/login/otp/request').send({ email: body.email }).expect(200);
    const message = outbox.findLast((item) => item.subject === 'Your TeamFlow sign-in code');
    expect(message.to).toBe(body.email);
    const code = message.text.match(/\b\d{6}\b/)[0];
    await api().post('/api/v1/auth/login/otp/verify').send({ email: body.email, code }).expect(200);
    expect((await User.findByEmail(body.email)).isEmailVerified).toBe(true);
  });

  it('reports when OTP email delivery is not configured outside tests', async () => {
    const u = await createUser();
    const previousNodeEnv = process.env.NODE_ENV;
    const previousSmtpHost = process.env.SMTP_HOST;
    process.env.SMTP_HOST = '';
    try {
      for (const nodeEnv of ['development', 'production']) {
        process.env.NODE_ENV = nodeEnv;
        const [known, unknown] = await Promise.all([
          api().post('/api/v1/auth/login/otp/request').send({ email: u.email }),
          api().post('/api/v1/auth/login/otp/request').send({ email: uniqueEmail('unknown') }),
        ]);
        expect(known.status).toBe(503);
        expect(known.body.code).toBe('EMAIL_DELIVERY_FAILED');
        expect(known.body).toEqual(unknown.body);
      }
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
      if (previousSmtpHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = previousSmtpHost;
    }
  });

  it('does not expose sign-in codes through the development outbox route', async () => {
    const u = await createUser();
    await api().post('/api/v1/auth/login/otp/request').send({ email: u.email }).expect(200);
    const response = await api().get('/api/v1/dev/outbox').query({ to: u.email }).expect(200);
    expect(response.body.data.emails).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ subject: 'Your TeamFlow sign-in code' }),
    ]));
  });

  it('invalidates an OTP after five incorrect attempts', async () => {
    const u = await createUser();
    await api().post('/api/v1/auth/login/otp/request').send({ email: u.email }).expect(200);
    const message = outbox.findLast((item) => item.subject === 'Your TeamFlow sign-in code');
    const code = message.text.match(/\b\d{6}\b/)[0];
    const wrongCode = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i += 1) {
      await api().post('/api/v1/auth/login/otp/verify').send({ email: u.email, code: wrongCode }).expect(401);
    }
    await api().post('/api/v1/auth/login/otp/verify').send({ email: u.email, code }).expect(401);
  });

  it('rejects an expired sign-in code', async () => {
    const u = await createUser();
    await api().post('/api/v1/auth/login/otp/request').send({ email: u.email }).expect(200);
    const message = outbox.findLast((item) => item.subject === 'Your TeamFlow sign-in code');
    const code = message.text.match(/\b\d{6}\b/)[0];
    await AuthToken.updateOne({ userId: u.user._id, purpose: 'login_otp' }, { expiresAt: new Date(Date.now() - 1000) });
    await api().post('/api/v1/auth/login/otp/verify').send({ email: u.email, code }).expect(401);
  });

  it('removes the old two-factor endpoints', async () => {
    const u = await createUser();
    await api().post('/api/v1/auth/2fa/setup').set(auth(u.token)).expect(404);
    await api().post('/api/v1/auth/2fa/verify').send({ twoFactorToken: 'invalid', code: '123456' }).expect(404);
  });
});

describe('system & errors', () => {
  it('serves health/readiness endpoints', async () => {
    await api().get('/healthz').expect(200);
    const ready = await api().get('/readyz').expect(200);
    expect(ready.body.checks.mongodb).toBe('up');
  });

  it('returns a standard 404 for unknown routes and malformed JSON as 400', async () => {
    const nf = await api().get('/api/v1/nothing-here').expect(404);
    expect(nf.body).toMatchObject({ success: false, code: 'ROUTE_NOT_FOUND' });
    const bad = await api().post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{bad').expect(400);
    expect(bad.body.code).toBe('BAD_JSON');
  });
});
