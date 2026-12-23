import { _electron as electron } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dataDirectory = path.join(root, '.e2e', 'full-flow');
fs.rmSync(dataDirectory, { recursive: true, force: true });
fs.mkdirSync(path.join(root, 'screenshots'), { recursive: true });

const steps = [];
function step(name) {
  steps.push(name);
  console.log(`\n=== ${steps.length}. ${name}`);
}

const env = { ...process.env, GYMFLOW_DATA_DIR: dataDirectory, GYMFLOW_DB_PATH: path.join(dataDirectory, 'gymflow.db'), LOCALAPPDATA: path.join(root, '.cache', 'localappdata') };
delete env.ELECTRON_RUN_AS_NODE;

const launchArgs = ['.'];
if (process.env.GYMFLOW_E2E_NO_SANDBOX === '1') launchArgs.push('--no-sandbox');

const app = await electron.launch({
  executablePath: path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
  args: launchArgs,
  cwd: root,
  env,
  timeout: 60_000
});

const consoleErrors = [];
const pageErrors = [];
app.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
const page = await app.firstWindow();
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));
await page.waitForLoadState('domcontentloaded');

async function expectText(text, timeout = 10_000) {
  await page.getByText(text, { exact: false }).first().waitFor({ timeout });
}

async function assertNoOverflow(label) {
  const metrics = await page.evaluate(() => {
    const root = document.documentElement;
    return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, bodyScroll: document.body.scrollWidth, innerWidth: window.innerWidth };
  });
  if (metrics.scrollWidth > metrics.clientWidth + 2) {
    throw new Error(`Horizontal overflow on ${label}: ${JSON.stringify(metrics)}`);
  }
  console.log(`  layout ok on ${label}: ${metrics.scrollWidth}px <= ${metrics.clientWidth}px`);
}

async function goto(hash) {
  await page.evaluate((next) => {
    window.location.hash = next;
  }, hash);
  await page.waitForTimeout(450);
}

async function logout() {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor({ timeout: 10_000 });
}

async function login(username, password) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Overview' }).waitFor({ timeout: 15_000 });
}

try {
  step('First run setup screen');
  await page.getByRole('heading', { name: 'Set up your gym' }).waitFor({ timeout: 20_000 });
  await page.getByLabel('Gym name').fill('Iron House Fitness');
  await page.getByLabel('Owner full name').fill('Test Owner');
  await page.getByLabel('Username').fill('owner');
  await page.getByLabel('Password', { exact: true }).fill('TestPass1234');
  await page.getByLabel('Confirm password').fill('TestPass1234');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await page.getByRole('heading', { name: 'Overview' }).waitFor({ timeout: 20_000 });
  await expectText('Active members');
  await expectText('No revenue activity yet');
  await assertNoOverflow('dashboard (empty)');
  console.log('  dashboard body:', (await page.locator('main').innerText()).slice(0, 120).replaceAll('\n', ' | '));

  step('Membership plans were seeded');
  await goto('/plans');
  await expectText('Membership plans');
  await expectText('Monthly');
  await expectText('Annual');
  await page.screenshot({ path: path.join(root, 'screenshots', 'plans.png') });

  step('Register a member');
  await goto('/members');
  await page.getByRole('button', { name: 'Add member' }).click();
  const memberDialog = page.getByRole('dialog');
  await memberDialog.getByLabel('Full name').fill('Ayesha Rahman');
  await memberDialog.getByLabel('Phone', { exact: true }).fill('01712345678');
  await memberDialog.getByLabel('Email').fill('ayesha@example.com');
  await memberDialog.getByLabel('Gender').selectOption('female');
  await memberDialog.getByLabel('Emergency contact name').fill('Karim Rahman');
  await memberDialog.getByLabel('Emergency contact phone').fill('01712345679');
  await memberDialog.getByLabel('Address').fill('House 12, Road 5, Dhanmondi, Dhaka');
  await memberDialog.getByLabel('Internal notes').fill('Prefers morning sessions.');
  await memberDialog.getByRole('button', { name: 'Register member' }).click();
  await page.getByRole('heading', { name: 'Ayesha Rahman' }).waitFor({ timeout: 15_000 });
  await expectText('M-0001');
  await expectText('No membership on record');
  await expectText('No payments recorded');
  await assertNoOverflow('member profile (new)');

  step('Sell a membership with discount and partial payment');
  await page.getByRole('button', { name: 'Start membership' }).click();
  const membershipDialog = page.getByRole('dialog');
  await membershipDialog.getByLabel('Plan').waitFor({ timeout: 10_000 });
  const selectedPlan = await membershipDialog.getByLabel('Plan', { exact: true }).evaluate((el) => el.options[el.selectedIndex]?.text ?? '');
  console.log('  selected plan:', selectedPlan);
  if (!selectedPlan.startsWith('Monthly')) throw new Error('Expected Monthly plan to be selected by default');
  await membershipDialog.getByLabel('Registration fee (৳)').fill('200');
  await membershipDialog.getByLabel('Discount (৳)').fill('100');
  await expectText('৳1,600');
  await membershipDialog.getByLabel('Amount received now (৳)').fill('1000');
  await membershipDialog.getByLabel('Reference number').fill('CASH-001');
  await membershipDialog.getByRole('button', { name: 'Start membership' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('Current membership');
  await expectText('৳1,600');
  await expectText('৳1,000');
  await expectText('৳600');
  await expectText('Active');
  console.log('  profile shows membership with ৳1,600 total / ৳1,000 paid / ৳600 due');
  await page.screenshot({ path: path.join(root, 'screenshots', 'member-profile.png'), fullPage: true });

  step('Collect the remaining balance and open the receipt');
  await page.getByRole('button', { name: 'Collect payment' }).first().click();
  const paymentDialog = page.getByRole('dialog');
  await paymentDialog.getByLabel('Membership').waitFor({ timeout: 10_000 });
  await paymentDialog.getByLabel('Amount received (৳)').fill('600');
  await paymentDialog.getByRole('button', { name: 'Record payment' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('All settled');
  await goto('/payments');
  await expectText('Ayesha Rahman');
  await expectText('৳1,000');
  await expectText('৳600');
  await page.getByRole('button', { name: 'Receipt' }).first().click();
  await expectText('Payment receipt');
  await expectText('Iron House Fitness');
  await expectText('Total received');
  await page.screenshot({ path: path.join(root, 'screenshots', 'receipt.png') });
  await page.getByRole('button', { name: 'Close receipt' }).click();
  await assertNoOverflow('payments');

  step('Attendance: check in, duplicate protection, check out');
  await goto('/attendance');
  const attendanceDialog = page.locator('.checkin-card');
  await attendanceDialog.getByLabel('Member').fill('Ayesha');
  await page.getByRole('option', { name: /Ayesha Rahman/ }).click();
  await attendanceDialog.getByRole('button', { name: 'Check in' }).click();
  await expectText('checked in');
  await page.getByRole('button', { name: 'Check out' }).first().waitFor({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Check out' }).first().click();
  await page.waitForTimeout(600);
  await expectText('checked out');
  await assertNoOverflow('attendance');
  await page.screenshot({ path: path.join(root, 'screenshots', 'attendance.png') });

  step('Memberships list and expiry filters');
  await goto('/memberships');
  await expectText('Ayesha Rahman');
  await expectText('Monthly');
  await page.getByRole('tab', { name: 'Expiring soon' }).click();
  await page.waitForTimeout(500);
  await expectText('Ayesha Rahman');
  await page.getByRole('tab', { name: 'Expired' }).click();
  await page.waitForTimeout(500);
  await expectText('No memberships found');
  await assertNoOverflow('memberships');

  step('Record an expense and add a category');
  await goto('/expenses');
  await page.getByRole('button', { name: 'Add expense' }).click();
  const expenseDialog = page.getByRole('dialog');
  await expenseDialog.getByLabel('Category').selectOption({ label: 'Rent' });
  await expenseDialog.getByLabel('Description').fill('Shop rent December');
  await expenseDialog.getByLabel('Amount (৳)').fill('12000');
  await expenseDialog.getByRole('button', { name: 'Record expense' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('Shop rent December');
  await expectText('৳12,000');
  await page.getByRole('button', { name: 'Categories' }).click();
  const categoryDialog = page.getByRole('dialog');
  await categoryDialog.getByLabel('New category').fill('Insurance');
  await categoryDialog.getByRole('button', { name: 'Add' }).click();
  await categoryDialog.getByText('Insurance').waitFor({ timeout: 10_000 });
  await categoryDialog.getByRole('button', { name: 'Close panel' }).click();
  await assertNoOverflow('expenses');
  await page.screenshot({ path: path.join(root, 'screenshots', 'expenses.png') });

  step('Equipment: add asset and log maintenance');
  await goto('/equipment');
  await page.getByRole('button', { name: 'Add equipment' }).click();
  const equipmentDialog = page.getByRole('dialog');
  await equipmentDialog.getByLabel('Name').fill('Treadmill 01');
  await equipmentDialog.getByLabel('Category').fill('Cardio');
  await equipmentDialog.getByLabel('Brand').fill('Life Fitness');
  await equipmentDialog.getByLabel('Purchase cost (৳)').fill('80000');
  await equipmentDialog.getByLabel('Interval (days)').fill('90');
  await equipmentDialog.getByRole('button', { name: 'Add equipment' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('Treadmill 01');
  await page.getByRole('button', { name: 'Log service' }).first().click();
  const maintenanceDialog = page.getByRole('dialog');
  await maintenanceDialog.getByLabel('Description').fill('Belt replacement');
  await maintenanceDialog.getByLabel('Cost (৳)').fill('2500');
  await maintenanceDialog.getByLabel('Performed by').fill('Technician Rana');
  await maintenanceDialog.getByRole('button', { name: 'Log maintenance' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('Treadmill 01');
  await page.getByRole('button', { name: 'History' }).first().click();
  await expectText('Belt replacement');
  await expectText('৳2,500');
  await page.getByRole('button', { name: 'Close panel' }).click();
  await assertNoOverflow('equipment');

  step('Trainers: add trainer with schedule and assign member');
  await goto('/staff');
  await page.getByRole('button', { name: 'Add trainer' }).click();
  const trainerDialog = page.getByRole('dialog');
  await trainerDialog.getByLabel('Full name').fill('Rahim Uddin');
  await trainerDialog.getByLabel('Phone').fill('01711111111');
  await trainerDialog.getByLabel('Specialization').fill('Strength training');
  await trainerDialog.getByRole('button', { name: 'Add day' }).click();
  await trainerDialog.getByRole('button', { name: 'Add trainer' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('Rahim Uddin');
  await page.getByRole('button', { name: 'Assign member' }).click();
  const assignDialog = page.getByRole('dialog');
  await assignDialog.getByLabel('Member').fill('Ayesha');
  await page.getByRole('option', { name: /Ayesha Rahman/ }).click();
  await assignDialog.getByRole('button', { name: 'Assign member' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('Ayesha Rahman');

  step('Staff: add staff member and pay salary');
  await page.getByRole('tab', { name: /Staff/ }).click();
  await page.getByRole('button', { name: 'Add staff' }).click();
  const staffDialog = page.getByRole('dialog');
  await staffDialog.getByLabel('Full name').fill('Karim Mia');
  await staffDialog.getByLabel('Position').fill('Cleaner');
  await staffDialog.getByLabel('Phone').fill('01722222222');
  await staffDialog.getByLabel('Monthly salary (৳)').fill('15000');
  await staffDialog.getByRole('button', { name: 'Add staff member' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('Karim Mia');
  await page.getByRole('button', { name: 'Pay salary' }).first().click();
  const salaryDialog = page.getByRole('dialog');
  await salaryDialog.getByLabel('Amount (৳)').fill('15000');
  await salaryDialog.getByRole('button', { name: 'Record salary' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await page.getByText('Salary payments').waitFor({ timeout: 10_000 });
  await page.waitForTimeout(600);
  await expectText('Karim Mia');
  await assertNoOverflow('staff');
  await page.screenshot({ path: path.join(root, 'screenshots', 'staff.png') });

  step('Expenses now include salary and maintenance costs');
  await goto('/expenses');
  await expectText('Shop rent December');
  await expectText('Salary — Karim Mia');
  await expectText('Maintenance — Treadmill 01');

  step('Reports reflect real data');
  await goto('/reports');
  await expectText('Cash collected');
  await page.waitForTimeout(900);
  await expectText('Membership value sold');
  await expectText('Net cash flow');
  await assertNoOverflow('reports');
  await page.screenshot({ path: path.join(root, 'screenshots', 'reports.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Expenses' }).click();
  await expectText('Karim Mia');
  await page.getByRole('tab', { name: 'Outstanding dues' }).click();
  await expectText('No outstanding dues');
  await page.getByRole('tab', { name: 'Attendance' }).click();
  await expectText('total');

  step('Settings: update reminder window, create user, inspect roles/backup/audit');
  await goto('/settings');
  await expectText('Gym information');
  await page.getByLabel('Expiry reminder window (days)').fill('14');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.waitForTimeout(600);
  await page.getByRole('tab', { name: 'Users' }).click();
  await page.getByRole('button', { name: 'New user' }).click();
  const userDialog = page.getByRole('dialog');
  await userDialog.getByLabel('Username').fill('reception');
  await userDialog.getByLabel('Full name').fill('Front Desk');
  await userDialog.getByLabel('Role').selectOption({ label: 'Receptionist' });
  await userDialog.getByLabel('Password', { exact: true }).fill('Reception123');
  await userDialog.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 });
  await expectText('reception');
  await page.getByRole('tab', { name: 'Roles & permissions' }).click();
  await expectText('Owner');
  await expectText('Full access');
  await page.getByRole('tab', { name: 'Backup & restore' }).click();
  await expectText('Create a backup');
  await expectText('Restore from a backup');
  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expectText('subscription.create');
  await expectText('payment.create');
  await assertNoOverflow('settings');
  await page.screenshot({ path: path.join(root, 'screenshots', 'settings-audit.png') });

  step('Sign out and sign in as the receptionist with restricted access');
  await logout();
  await login('reception', 'Reception123');
  const navText = await page.locator('.sidebar__nav').innerText();
  console.log('  receptionist nav:', navText.replaceAll('\n', ', '));
  if (navText.includes('Expenses') || navText.includes('Settings') || navText.includes('Reports')) {
    throw new Error('Receptionist should not see admin navigation');
  }
  await goto('/expenses');
  await expectText('You do not have access to this page');
  await goto('/');
  await page.getByRole('heading', { name: 'Overview' }).waitFor({ timeout: 10_000 });

  step('Sign back in as owner');
  await logout();
  await login('owner', 'TestPass1234');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(root, 'screenshots', 'dashboard.png'), fullPage: true });
  await expectText('৳1,600');
  await assertNoOverflow('dashboard (data)');

  step('Verify persistence across restart');
  await app.close();
  const app2 = await electron.launch({
    executablePath: path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
    args: launchArgs,
    cwd: root,
    env,
    timeout: 60_000
  });
  const page2 = await app2.firstWindow();
  page2.on('pageerror', (error) => pageErrors.push(String(error)));
  await page2.waitForLoadState('domcontentloaded');
  await page2.getByLabel('Username').waitFor({ timeout: 20_000 });
  await page2.getByLabel('Username').fill('owner');
  await page2.getByLabel('Password').fill('TestPass1234');
  await page2.getByRole('button', { name: 'Sign in' }).click();
  await page2.getByRole('heading', { name: 'Overview' }).waitFor({ timeout: 20_000 });
  await page2.getByText('৳1,600').first().waitFor({ timeout: 15_000 });
  await page2.evaluate(() => {
    window.location.hash = '/members';
  });
  await page2.getByText('Ayesha Rahman').first().waitFor({ timeout: 15_000 });
  await app2.close();
  console.log('  data survived a full app restart');

  console.log('\n=== RESULT');
  console.log(`Steps passed: ${steps.length}`);
  console.log(`Page errors: ${pageErrors.length}`);
  for (const error of pageErrors) console.log('  PAGE ERROR:', error);
  console.log(`Console errors: ${consoleErrors.length}`);
  for (const error of consoleErrors) console.log('  CONSOLE ERROR:', error);
  if (pageErrors.length > 0) process.exitCode = 1;
} catch (error) {
  console.error('\nE2E FAILED at step:', steps.at(-1));
  console.error(error);
  try {
    await page.screenshot({ path: path.join(root, 'screenshots', 'e2e-failure.png'), fullPage: true });
    console.error('PAGE TEXT:', (await page.locator('body').innerText()).slice(0, 2500));
  } catch {}
  process.exitCode = 1;
  try {
    await app.close();
  } catch {}
}
