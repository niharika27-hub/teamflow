import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { Plan, FeatureFlag, User } from '../src/models/index.js';
import { outbox } from '../src/services/emailService.js';

let mongod;
export const app = createApp();
export const api = () => request(app);

export async function startDb() {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri('teamflow_test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // build indexes
  await Promise.all([Plan.ensureDefaults(), FeatureFlag.ensureDefaults()]);
}

export async function stopDb() {
  await disconnectDB();
  await mongod?.stop();
}

/** Wipe all collections except the seeded plans/flags. */
export async function resetDb() {
  const keep = ['plans', 'featureflags'];
  await Promise.all(Object.values(mongoose.connection.collections).filter((c) => !keep.includes(c.collectionName)).map((c) => c.deleteMany({})));
  outbox.length = 0;
}

let counter = 0;
export const uniqueEmail = (prefix = 'user') => `${prefix}${Date.now()}${counter++}@example.com`;
export const PASSWORD = 'Passw0rdTest';

/** Register, verify the email through the captured outbox, and log in. */
export async function createUser(overrides = {}) {
  const email = overrides.email || uniqueEmail();
  const fullName = overrides.fullName || 'Test User';
  await api().post('/api/v1/auth/register').send({ fullName, email, password: PASSWORD, confirmPassword: PASSWORD }).expect(201);
  const mail = outbox.filter((m) => m.to === email).pop();
  const token = new URL(mail.link).searchParams.get('token');
  await api().post('/api/v1/auth/verify-email').send({ token }).expect(200);
  const res = await api().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
  const user = await User.findByEmail(email);
  if (overrides.globalRole) { user.globalRole = overrides.globalRole; await user.save(); }
  return { email, token: res.body.data.accessToken, user, cookies: res.headers['set-cookie'] };
}

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

export async function createOrg(token, name = 'Acme Inc') {
  const res = await api().post('/api/v1/organisations').set(auth(token)).send({ name }).expect(201);
  return res.body.data.organisation;
}

/** Invite an existing user and accept the invitation; returns membership role result. */
export async function addMember(ownerToken, orgId, member, role = 'member') {
  await api().post(`/api/v1/organisations/${orgId}/invitations`).set(auth(ownerToken)).send({ email: member.email, role }).expect(201);
  const mail = outbox.filter((m) => m.to === member.email).pop();
  const token = new URL(mail.link).searchParams.get('token');
  await api().post('/api/v1/invitations/accept').set(auth(member.token)).send({ token }).expect(200);
}
