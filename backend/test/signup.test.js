const test = require('node:test');
const assert = require('node:assert/strict');
const { useTestApp, request, newUser, PASSWORD } = require('./helpers/testApp');
const { startFakeMailServer } = require('./helpers/fakeMailServer');
const { readMailSettings } = require('../config/mail');
const { signupEmailLimit, signupCodeLimit } = require('../middleware/rateLimits');
const User = require('../models/User');
const PendingSignup = require('../models/PendingSignup');

useTestApp();
let mail;
let count = 0;

test.before(async () => {
  mail = await startFakeMailServer();
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(mail.port), SMTP_USER: 'spark@example.test', SMTP_PASS: 'x' });
});
test.after(() => mail.close());
test.beforeEach(() => {
  mail.messages.length = 0;
  mail.state.refuse = false;
  signupEmailLimit.resetKey('127.0.0.1');
  signupCodeLimit.resetKey('127.0.0.1');
});

const newEmail = () => `person${++count}@example.test`;
const register = (email, extra = {}) => request('POST', '/api/auth/register', { email, password: PASSWORD, ...extra });
const verify = (signupId, code) => request('POST', '/api/auth/verify', { signupId, code });
const resend = (signupId) => request('POST', '/api/auth/resend', { signupId });
const login = (email, password = PASSWORD) => request('POST', '/api/auth/login', { email, password });
const lastCode = () => mail.messages.at(-1).match(/code is (\d{6})/)[1];
const wrong = (code) => (code === '000000' ? '000001' : '000000');
// Pretend the last code was sent two minutes ago
const passCooldown = (email) => PendingSignup.updateMany({ email }, { $set: { sentAt: [new Date(Date.now() - 120000)] } });

test('the profile is created only after the emailed code is entered', async () => {
  const email = newEmail();
  const res = await register(` ${email.toUpperCase()} `, { name: 'Asha' });
  assert.equal(res.status, 202);
  assert.equal(res.body.data.delivery, 'email');
  assert.equal(res.body.data.token, undefined);
  assert.equal(mail.messages.length, 1);
  assert.match(mail.messages[0], new RegExp(`^To: .*${email}`, 'm'));
  assert.ok(!JSON.stringify(res.body).includes(lastCode()), 'the answer must not reveal the code');
  assert.equal(await User.countDocuments({ email }), 0);
  assert.equal((await login(email)).status, 401);

  const done = await verify(res.body.data.signupId, lastCode());
  assert.equal(done.status, 201);
  assert.deepEqual([done.body.data.user.name, done.body.data.user.email, done.body.data.user.cashAmount], ['Asha', email, 0]);
  assert.equal((await request('GET', '/api/profile', undefined, done.body.data.token)).status, 200);
  assert.equal((await login(email)).status, 200, 'the chosen password works');
  assert.equal((await login(email, 'wrong-one')).status, 401);
  assert.equal(await PendingSignup.countDocuments({ email }), 0);
  assert.equal((await verify(res.body.data.signupId, lastCode())).status, 410, 'a code works once');
});

test('people who already have a profile sign in as before, and cannot be signed up again', async () => {
  const u = await newUser();
  assert.equal((await login(u.email)).status, 200);
  const res = await register(u.email);
  assert.equal(res.status, 400);
  assert.match(res.body.message, /already registered/);
  assert.equal(mail.messages.length, 0);
});

test('five wrong codes block even the right one, until a new code is sent', async () => {
  const email = newEmail();
  const { signupId } = (await register(email)).body.data;
  const code = lastCode();
  const first = await verify(signupId, wrong(code));
  assert.equal(first.status, 400);
  assert.match(first.body.message, /4 tries left/);
  await Promise.all([1, 2, 3, 4, 5, 6].map(() => verify(signupId, wrong(code))));
  assert.equal((await verify(signupId, code)).status, 400);
  assert.equal(await User.countDocuments({ email }), 0);

  await passCooldown(email);
  assert.equal((await resend(signupId)).status, 200);
  assert.equal((await verify(signupId, lastCode())).status, 201);
});

test('an expired code is refused, and a new code replaces the old one', async () => {
  const email = newEmail();
  const { signupId } = (await register(email)).body.data;
  const old = lastCode();
  await PendingSignup.updateOne({ email }, { $set: { codeExpiresAt: new Date(Date.now() - 1000) } });
  assert.match((await verify(signupId, old)).body.message, /expired/);
  await passCooldown(email);
  await resend(signupId);
  if (lastCode() !== old) assert.equal((await verify(signupId, old)).status, 400);
  assert.equal((await verify(signupId, lastCode())).status, 201);
});

test('a second code needs a minute, and two clicks send only one', async () => {
  const email = newEmail();
  const { signupId } = (await register(email)).body.data;
  assert.equal((await resend(signupId)).status, 429);
  await passCooldown(email);
  const both = await Promise.all([resend(signupId), resend(signupId)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 429]);
  assert.equal(mail.messages.length, 2);
});

test('one address gets at most five emails an hour', async () => {
  const email = newEmail();
  for (let i = 0; i < 5; i++) assert.equal((await register(email)).status, 202);
  assert.equal((await register(email)).status, 429);
  assert.equal(mail.messages.length, 5);
});

test('one visitor cannot send emails to endless addresses', async () => {
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push((await register(newEmail())).status);
  assert.deepEqual([statuses[19], statuses[20]], [202, 429]);
});

test('someone else signing up with your address cannot use your code', async () => {
  const email = newEmail();
  const mine = (await register(email)).body.data;
  const myCode = lastCode();
  const theirs = (await register(email, { password: 'attacker' })).body.data;
  if (lastCode() !== myCode) assert.equal((await verify(theirs.signupId, myCode)).status, 400);
  assert.equal((await verify(mine.signupId, myCode)).status, 201, 'your own code still works');
  assert.equal((await login(email)).status, 200);
  assert.equal((await login(email, 'attacker')).status, 401);
  assert.equal((await verify(theirs.signupId, lastCode())).status, 410);
});

test('the right code sent twice at once creates one profile', async () => {
  const email = newEmail();
  const { signupId } = (await register(email)).body.data;
  const results = await Promise.all([verify(signupId, lastCode()), verify(signupId, lastCode())]);
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.ok(results.every((r) => r.status < 500));
  assert.equal(await User.countDocuments({ email }), 1);
});

test('if the email cannot be sent, the person is told and nothing is kept', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  mail.state.refuse = true;
  const email = newEmail();
  const res = await register(email);
  assert.equal(res.status, 502);
  assert.match(res.body.message, /could not send/);
  assert.equal(await PendingSignup.countDocuments({ email }), 0);
  assert.ok(!String(log.mock.calls[0].arguments[0]).includes(email));
});

test('without a mail service the code goes to the server window, but never on a live site', async (t) => {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  t.after(() => { Object.assign(process.env, { SMTP_HOST, SMTP_USER, SMTP_PASS }); delete process.env.NODE_ENV; });
  for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) delete process.env[key];
  const log = t.mock.method(console, 'log', () => {});
  const email = newEmail();
  const { body } = await register(email);
  assert.equal(body.data.delivery, 'console');
  const code = log.mock.calls.map((c) => String(c.arguments[0])).join().match(/: (\d{6})/)[1];
  assert.ok(!JSON.stringify(body).includes(code));
  assert.equal((await verify(body.data.signupId, code)).status, 201);

  process.env.NODE_ENV = 'production';
  assert.equal((await register(newEmail())).status, 503);
});

test('bad sign-up input gets a clear 400 and sends nothing', async () => {
  for (const email of ['nope', 'a@b', 'a@b.c, d@e.f', 'a@b.c\r\nBcc: d@e.f', '<a@b.c>', { $ne: 1 }]) {
    assert.equal((await register(email)).status, 400, String(email));
  }
  assert.equal((await register(newEmail(), { password: '12345' })).status, 400);
  assert.equal((await verify({ $ne: 1 }, '123456')).status, 400);
  assert.equal((await verify('a'.repeat(64), { $ne: 1 })).status, 400);
  assert.equal((await verify('a'.repeat(64), '123456')).status, 410);
  assert.equal((await resend('a'.repeat(64))).status, 410);
  assert.equal(mail.messages.length, 0);
});

test('mail settings: all empty is off, half filled is an error, encryption is required', () => {
  assert.equal(readMailSettings({}), null);
  assert.equal(readMailSettings({ SMTP_PORT: '465' }), null);
  assert.throws(() => readMailSettings({ SMTP_HOST: 'h', SMTP_USER: 'u' }), /SMTP_PASS/);
  const full = { SMTP_HOST: 'smtp.example.test', SMTP_USER: 'u@example.test', SMTP_PASS: 'p' };
  assert.throws(() => readMailSettings({ ...full, SMTP_PORT: 'abc' }), /SMTP_PORT/);
  assert.equal(readMailSettings(full).transport.secure, true);
  assert.equal(readMailSettings({ ...full, SMTP_PORT: '587' }).transport.requireTLS, true);
});
