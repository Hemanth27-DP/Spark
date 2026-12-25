(function () {
  const messageEl = document.getElementById('profile-message');
  const profileForm = document.getElementById('profile-form');
  const passwordForm = document.getElementById('password-form');
  const balanceForm = document.getElementById('balance-form');
  const btnDelete = document.getElementById('btn-delete-account');

  if (!requireAuth()) return;

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

  function showMessage(text, isError) {
    messageEl.textContent = text;
    messageEl.className = 'mb-4 p-4 rounded-xl text-sm font-medium border transition-all duration-200 ' + (isError ? 'bg-red-500/10 border-red-500/50 text-red-400' : 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400');
    messageEl.classList.remove('hidden');
  }

  async function loadProfile() {
    try {
      const { data } = await apiGet('/api/profile');
      const u = data.user;
      if (u) {
        document.getElementById('name').value = u.name || '';
        document.getElementById('email').value = u.email || '';
        document.getElementById('cashAmount').value = u.cashAmount ?? '';
        document.getElementById('bankAmount').value = u.bankAmount ?? '';
      }
    } catch (err) {
      showMessage(err.message || 'Failed to load profile', true);
    }
  }

  profileForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    if (!email) {
      showMessage('Email is required.', true);
      return;
    }
    try {
      await apiPut('/api/profile', { name, email });
      showMessage('Profile updated.');
      if (typeof showToast === 'function') showToast('success', 'Profile updated.');
    } catch (err) {
      showMessage(err.message || 'Update failed.', true);
      if (typeof showToast === 'function') showToast('error', err.message);
    }
  });

  passwordForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    if (!currentPassword || !newPassword) {
      showMessage('Current and new password are required.', true);
      return;
    }
    if (newPassword.length < 6) {
      showMessage('New password must be at least 6 characters.', true);
      return;
    }
    try {
      await apiPut('/api/profile/password', { currentPassword, newPassword });
      showMessage('Password updated.');
      if (typeof showToast === 'function') showToast('success', 'Password updated.');
      document.getElementById('currentPassword').value = '';
      document.getElementById('newPassword').value = '';
    } catch (err) {
      showMessage(err.message || 'Change password failed.', true);
      if (typeof showToast === 'function') showToast('error', err.message);
    }
  });

  balanceForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const cashAmount = parseFloat(document.getElementById('cashAmount').value);
    const bankAmount = parseFloat(document.getElementById('bankAmount').value);
    const password = document.getElementById('balancePassword').value;
    if (isNaN(cashAmount) || isNaN(bankAmount) || cashAmount < 0 || bankAmount < 0) {
      showMessage('Enter valid non-negative amounts.', true);
      return;
    }
    if (!password) {
      showMessage('Password is required to update balance.', true);
      return;
    }
    const btn = document.getElementById('btn-balance-submit');
    if (typeof setLoading === 'function') setLoading(btn, true);
    try {
      await apiPut('/api/balance', { cashAmount, bankAmount, password });
      if (typeof showToast === 'function') showToast('success', 'Balance updated.');
      showMessage('Balance updated.');
      document.getElementById('balancePassword').value = '';
    } catch (err) {
      showMessage(err.message || 'Update failed.', true);
      if (typeof showToast === 'function') showToast('error', err.message || 'Incorrect password or update failed.');
    } finally {
      if (typeof setLoading === 'function') setLoading(btn, false);
    }
  });

  btnDelete.addEventListener('click', async function () {
    if (!confirm('Permanently delete your account and all data? This cannot be undone.')) return;
    try {
      await apiDelete('/api/profile');
      if (typeof showToast === 'function') showToast('success', 'Account deleted.');
      setToken(null);
      window.location.href = 'register.html';
    } catch (err) {
      showMessage(err.message || 'Delete failed.', true);
      if (typeof showToast === 'function') showToast('error', err.message);
    }
  });

  loadProfile();
})();
