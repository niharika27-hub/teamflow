// Development seed: creates one account per role plus demo data.
//   npm run seed            (uses SEED_PASSWORD or generates a random one and prints it)
// Refuses to run when NODE_ENV=production so default credentials can never reach production.
import crypto from 'crypto';
import { env, validateEnv } from '../src/config/env.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  User, Organisation, Membership, Workspace, Task, Subscription, Plan, FeatureFlag, AuditLog, Notification,
} from '../src/models/index.js';
import { hashPassword } from '../src/services/authService.js';

if (env.isProd) {
  console.error('Refusing to seed in production.');
  process.exit(1);
}
validateEnv();

const password = process.env.SEED_PASSWORD || `Tf${crypto.randomBytes(6).toString('hex')}9A`;
const accounts = [
  { fullName: 'Sam Superadmin', email: 'superadmin@teamflow.dev', globalRole: 'superadmin' },
  { fullName: 'Olivia Owner', email: 'owner@teamflow.dev' },
  { fullName: 'Adam Admin', email: 'admin@teamflow.dev' },
  { fullName: 'Mia Member', email: 'member@teamflow.dev' },
];

async function upsertUser(a) {
  const passwordHash = await hashPassword(password);
  return User.findOneAndUpdate(
    { email: a.email },
    { ...a, passwordHash, isEmailVerified: true, isActive: true },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
}

async function main() {
  await connectDB();
  await Promise.all([Plan.ensureDefaults(), FeatureFlag.ensureDefaults()]);
  const [, owner, admin, member] = await Promise.all(accounts.map(upsertUser));

  let org = await Organisation.findOne({ slug: 'demo-org' });
  if (!org) {
    org = await Organisation.create({ name: 'Demo Org', slug: 'demo-org', description: 'Seeded demo organisation', ownerId: owner._id, plan: 'pro', subscriptionStatus: 'active' });
    await Subscription.create({ organisationId: org._id, plan: 'pro', status: 'active', simulated: true, currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 30 * 86400000) });
    await Membership.create([
      { organisationId: org._id, userId: owner._id, role: 'owner' },
      { organisationId: org._id, userId: admin._id, role: 'admin' },
      { organisationId: org._id, userId: member._id, role: 'member' },
    ]);
    const [web, mobile] = await Workspace.create([
      { organisationId: org._id, name: 'Website Redesign', description: 'Marketing site refresh', createdBy: owner._id },
      { organisationId: org._id, name: 'Mobile App', description: 'iOS and Android client', createdBy: admin._id },
    ]);
    const statuses = ['todo', 'in_progress', 'in_review', 'completed'];
    const priorities = ['low', 'medium', 'high', 'urgent'];
    const titles = ['Design hero section', 'Set up CI pipeline', 'Write onboarding copy', 'Fix login bug', 'Review pricing page', 'Add dark mode', 'Audit accessibility', 'Optimise images'];
    await Task.create(titles.map((title, i) => ({
      organisationId: org._id, workspaceId: i % 2 ? mobile._id : web._id, title, createdBy: owner._id,
      assignedTo: [owner._id, admin._id, member._id][i % 3], status: statuses[i % 4], priority: priorities[i % 4],
      dueDate: new Date(Date.now() + (i - 2) * 86400000),
    })));
    await AuditLog.create([
      { organisationId: org._id, actorId: owner._id, action: 'organisation.create', resourceType: 'organisation', resourceId: String(org._id) },
      { organisationId: org._id, actorId: owner._id, action: 'member.invite', resourceType: 'user', metadata: { email: admin.email } },
    ]);
    await Notification.create({ userId: member._id, organisationId: org._id, type: 'task_assigned', title: 'New task assigned', message: 'Owner assigned you "Fix login bug".' });
  }

  console.log('\nSeed complete. Development accounts (password shown once):\n');
  console.table(accounts.map((a) => ({ role: a.globalRole === 'superadmin' ? 'super admin' : a.email.split('@')[0], email: a.email })));
  console.log(`Password for all accounts: ${password}`);
  console.log('Set SEED_PASSWORD in your environment to choose your own.\n');
  await disconnectDB();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDB();
  process.exit(1);
});
