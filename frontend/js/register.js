/**
 * Sign-up in two steps on one page: fill in the form, then enter the emailed code.
 */
(function () {
  const SAVED_KEY = 'spark_pending_signup';
  const registerForm = document.getElementById('register-form');
  const codeForm = document.getElementById('code-form');
  const codeInput = document.getElementById('code');
  const btnRegister = document.getElementById('btn-submit');
  const btnVerify = document.getElementById('btn-verify');
  const btnResend = document.getElementById('btn-resend');
  let pending = null;
  let countdown = null;

  // Kept for this tab only, so refreshing the page does not lose the code step. Never holds the password.
  function savePending(value) {
    pending = value;
    if (value) sessionStorage.setItem(SAVED_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(SAVED_KEY);
  }

  function readPending() {
    try { return JSON.parse(sessionStorage.getItem(SAVED_KEY)); } catch { return null; }
  }

  function startCountdown() {
    clearInterval(countdown);
    function tick() {
      const seconds = Math.ceil((pending.resendAt - Date.now()) / 1000);
      btnResend.disabled = seconds > 0;
      btnResend.textContent = seconds > 0 ? 'Send a new code in ' + seconds + 's' : 'Send a new code';
      if (seconds <= 0) clearInterval(countdown);
    }
    countdown = setInterval(tick, 1000);
    tick();
  }

  function showCodeStep() {
    const emailed = pending.delivery === 'email';
    document.getElementById('page-subtitle').textContent = emailed ? 'Check your email' : 'Enter your code';
    document.getElementById('code-intro').textContent = emailed
      ? 'We sent a 6-digit code to ' + pending.email + '. It works for ' + pending.codeMinutes + ' minutes. If you cannot see it, look in your spam folder.'
      : 'Email is not set up in Spark yet, so nothing was sent to ' + pending.email + '. The code is in the window where the Spark server is running.';
    registerForm.classList.add('hidden');
    codeForm.classList.remove('hidden');
    codeInput.focus();
    startCountdown();
  }

  function showFormStep() {
    clearInterval(countdown);
    savePending(null);
    document.getElementById('page-subtitle').textContent = 'Create your account';
    codeInput.value = '';
    codeForm.classList.add('hidden');
    registerForm.classList.remove('hidden');
  }

  function codeSent(data) {
    savePending({
      signupId: data.signupId, email: data.email, delivery: data.delivery,
      codeMinutes: data.codeMinutes, resendAt: Date.now() + data.resendInSeconds * 1000
    });
    showCodeStep();
  }

  registerForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    if (!email || !password) {
      showFormMessage('Email and password are required.', true);
      return;
    }
    if (password.length < 6) {
      showFormMessage('Password must be at least 6 characters.', true);
      return;
    }
    btnRegister.disabled = true;
    btnRegister.textContent = 'Sending code...';
    try {
      const res = await apiPost('/api/auth/register', { name, email, password });
      document.getElementById('password').value = '';
      hideFormMessage();
      codeSent(res.data);
    } catch (err) {
      showFormMessage(err.message || 'Registration failed.', true);
    } finally {
      btnRegister.disabled = false;
      btnRegister.textContent = 'Continue';
    }
  });

  codeForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    btnVerify.disabled = true;
    try {
      const res = await apiPost('/api/auth/verify', { signupId: pending.signupId, code: codeInput.value });
      savePending(null);
      clearInterval(countdown);
      setToken(res.data.token);
      showFormMessage('Email verified. Your profile is ready.', false);
      setTimeout(function () { window.location.href = 'index.html'; }, 800);
    } catch (err) {
      showFormMessage(err.message || 'Could not check the code.', true);
      btnVerify.disabled = false;
      codeInput.select();
    }
  });

  btnResend.addEventListener('click', async function () {
    btnResend.disabled = true;
    try {
      const res = await apiPost('/api/auth/resend', { signupId: pending.signupId });
      codeInput.value = '';
      codeSent(res.data);
      showFormMessage('A new code is on its way. The old one no longer works.', false);
    } catch (err) {
      showFormMessage(err.message || 'Could not send a new code.', true);
      btnResend.disabled = false;
    }
  });

  document.getElementById('btn-start-again').addEventListener('click', function () {
    hideFormMessage();
    showFormStep();
  });

  pending = readPending();
  if (pending) showCodeStep();
})();
