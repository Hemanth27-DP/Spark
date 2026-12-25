(function () {
  const form = document.getElementById('login-form');
  const messageEl = document.getElementById('form-message');
  const btn = document.getElementById('btn-submit');

  function showMessage(text, isError) {
    messageEl.textContent = text;
    messageEl.className = 'mb-4 p-3 rounded-lg text-sm ' + (isError ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400');
    messageEl.classList.remove('hidden');
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) {
      showMessage('Please enter email and password.', true);
      return;
    }
    btn.disabled = true;
    try {
      const res = await apiPost('/api/auth/login', { email, password });
      setToken(res.data.token);
      showMessage('Logged in successfully.', false);
      setTimeout(function () { window.location.href = 'index.html'; }, 500);
    } catch (err) {
      showMessage(err.message || 'Login failed.', true);
    } finally {
      btn.disabled = false;
    }
  });
})();
