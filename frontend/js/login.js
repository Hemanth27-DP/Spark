(function () {
  const btn = document.getElementById('btn-submit');

  document.getElementById('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) {
      showFormMessage('Please enter email and password.', true);
      return;
    }
    btn.disabled = true;
    try {
      const res = await apiPost('/api/auth/login', { email, password });
      setToken(res.data.token);
      showFormMessage('Logged in successfully.', false);
      setTimeout(function () { window.location.href = 'index.html'; }, 500);
    } catch (err) {
      showFormMessage(err.message || 'Login failed.', true);
    } finally {
      btn.disabled = false;
    }
  });
})();
