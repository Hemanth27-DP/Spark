(function () {
  const form = document.getElementById('register-form');
  const messageEl = document.getElementById('form-message');
  const btn = document.getElementById('btn-submit');

  function showMessage(text, isError) {
    messageEl.textContent = text;
    messageEl.className = 'mb-4 p-3 rounded-lg text-sm ' + (isError ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400');
    messageEl.classList.remove('hidden');
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) {
      showMessage('Email and password are required.', true);
      return;
    }
    if (password.length < 6) {
      showMessage('Password must be at least 6 characters.', true);
      return;
    }
    btn.disabled = true;
    try {
      const res = await apiPost('/api/auth/register', { name, email, password });
      setToken(res.data.token);
      showMessage('Account created. Redirecting...', false);
      setTimeout(function () { window.location.href = 'index.html'; }, 500);
    } catch (err) {
      showMessage(err.message || 'Registration failed.', true);
    } finally {
      btn.disabled = false;
    }
  });
})();
