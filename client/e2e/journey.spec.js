// End-to-end test of the main user journey against the real API and database.
// Email verification uses the development outbox endpoint (GET /api/v1/dev/outbox), which only exists outside production.
import { expect, test } from '@playwright/test';

const API = process.env.E2E_API_URL || 'http://localhost:5000/api/v1';
const PASSWORD = 'E2ePassw0rd1';
const stamp = Date.now();
const owner = { name: 'Eve Owner', email: `e2e.owner.${stamp}@example.com` };
const invitee = `e2e.invitee.${stamp}@example.com`;

async function latestLink(request, to) {
  for (let i = 0; i < 20; i += 1) {
    const res = await request.get(`${API}/dev/outbox`, { params: { to } });
    const emails = (await res.json()).data.emails;
    if (emails.length) return emails.at(-1).link;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email captured for ${to}`);
}

test('register → verify → login → organisation → invite → workspace → task → usage → plan limit → upgrade → logout', async ({ page, request }) => {
  // 1. Register
  await page.goto('/register');
  await page.getByLabel('Full name').fill(owner.name);
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();

  // 2. Verify through the captured email link (test-compatible flow)
  const link = await latestLink(request, owner.email);
  await page.goto(new URL(link).pathname + new URL(link).search);
  await expect(page.getByText('Your email is verified')).toBeVisible();

  // 3. Log in
  await page.getByRole('link', { name: 'Log in' }).click();
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/app\/new/);

  // 4. Create an organisation
  await page.getByLabel('Organisation name').fill('E2E Labs');
  await page.getByRole('button', { name: 'Create organisation' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Labs' })).toBeVisible();
  await expect(page.getByText('Team members').first()).toBeVisible();

  // 5. Invite a member
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Team' }).click();
  await page.getByRole('button', { name: 'Invite member' }).click();
  await page.getByLabel('Email address').fill(invitee);
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(`Invitation sent to ${invitee}`)).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Invitations' }).click();
  await expect(page.getByRole('cell', { name: invitee })).toBeVisible();

  // 6. Create a workspace
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Workspaces' }).click();
  await page.getByRole('button', { name: 'New workspace' }).first().click();
  await page.getByLabel('Name').fill('Launch plan');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('link', { name: 'Launch plan' })).toBeVisible();

  // 7. Create a task, then move it on the board (status is persisted by the API)
  await page.getByRole('link', { name: 'Launch plan' }).click();
  await page.getByRole('button', { name: 'New task' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Write release notes');
  await dialog.getByLabel('Priority').selectOption('high');
  await dialog.getByRole('button', { name: 'Create task' }).click();
  const card = page.getByRole('button', { name: /Task: Write release notes/ });
  await expect(card).toBeVisible();
  await card.dragTo(page.getByRole('region', { name: 'In Progress column' }));
  await expect(page.getByRole('region', { name: 'In Progress column' }).getByText('Write release notes')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'In Progress column' }).getByText('Write release notes')).toBeVisible(); // persisted
  // update the task through the modal
  await page.getByRole('button', { name: /Task: Write release notes/ }).click();
  await page.getByRole('dialog').getByLabel('Status').selectOption('completed');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('region', { name: 'Completed column' }).getByText('Write release notes')).toBeVisible();

  // 8. Usage analytics
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Usage' }).click();
  await expect(page.getByRole('heading', { name: 'Usage analytics' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Workspaces' })).toHaveAttribute('aria-valuenow', '50');

  // 9. Hit the free-plan limit (2 workspaces): the third one is blocked with an upgrade prompt
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Workspaces' }).click();
  await page.getByRole('button', { name: 'New workspace' }).first().click();
  await page.getByLabel('Name').fill('Second space');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('link', { name: 'Second space' })).toBeVisible();
  await page.getByRole('button', { name: 'New workspace' }).first().click();
  await page.getByLabel('Name').fill('Third space');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('dialog', { name: 'Upgrade to continue' })).toContainText('allows 2 workspaces');

  // 10. Upgrade. With Stripe keys this redirects to Stripe Checkout (test mode); otherwise the dev simulator applies instantly.
  await page.getByRole('link', { name: 'View plans' }).click();
  await expect(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
  // E2E_STRIPE=1 means the API has Stripe test keys configured: the flow then ends at the hosted Checkout page.
  const stripe = process.env.E2E_STRIPE === '1';
  if (!stripe) await expect(page.getByText(/Development billing simulator/)).toBeVisible();
  await page.getByRole('button', { name: 'Upgrade to Pro' }).click();
  if (!stripe) {
    await expect(page.getByRole('button', { name: 'Current plan' })).toBeVisible();
    await expect(page.getByText('Switched to Pro')).toBeVisible();
  } else {
    await page.waitForURL(/checkout\.stripe\.com/);
    return; // Stripe-hosted page: card entry is outside this test
  }

  // the previously blocked action now succeeds
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Workspaces' }).click();
  await page.getByRole('button', { name: 'New workspace' }).first().click();
  await page.getByLabel('Name').fill('Third space');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('link', { name: 'Third space' })).toBeVisible();

  // 11. Log out
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login/); // session is really gone
});
