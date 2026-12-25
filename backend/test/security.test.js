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
