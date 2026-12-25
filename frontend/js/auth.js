/**
 * Auth helper - redirect to login if not authenticated (call on protected pages)
 */
(function () {
  const publicPages = ['login.html', 'register.html'];
  const current = window.location.pathname.split('/').pop() || 'index.html';
  if (publicPages.includes(current)) return;
  if (!apiIsLoggedIn()) {
    window.location.href = 'login.html';
  }
})();

function apiIsLoggedIn() {
  return typeof isLoggedIn === 'function' ? isLoggedIn() : !!localStorage.getItem('expense_tracker_token');
}
