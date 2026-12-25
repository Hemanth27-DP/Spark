const test = require('node:test');
const assert = require('node:assert/strict');
const { requireJwtSecret } = require('../config/env');
const { escapeHtml } = require('../../frontend/js/ui.js');

test('a missing, short or published JWT secret is refused', () => {
  for (const JWT_SECRET of [undefined, '', '   ', 'short', 'your-secret-key', 'your-secret-key-change-in-production']) {
    assert.throws(() => requireJwtSecret({ JWT_SECRET }), /JWT_SECRET/);
  }
});

test('a long private JWT secret is accepted', () => {
  const secret = 'a1'.repeat(24);
  assert.equal(requireJwtSecret({ JWT_SECRET: secret }), secret);
});

test('escapeHtml neutralises HTML and quotes', () => {
  assert.equal(escapeHtml('<img src=x onerror="a(\'b\')"> & co'),
    '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt; &amp; co');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(0), '0');
});

test('a database that others may reach without a lock gives a warning', () => {
  const { databaseWarning } = require('../config/db');
  for (const safe of ['mongodb://127.0.0.1:27017/spark', 'mongodb://localhost/spark', 'mongodb+srv://me:pw@cluster0.example.net/spark', 'mongodb://me:pw@db.example.net/spark?tls=true']) {
    assert.equal(databaseWarning(safe), null, safe);
  }
  assert.match(databaseWarning('mongodb://192.168.1.5:27017/spark'), /user name and password or encryption/);
  assert.doesNotMatch(databaseWarning('mongodb://me:topsecret@db.example.net/spark'), /topsecret/);
});
