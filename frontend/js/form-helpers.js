/**
 * Shared by the sign-in and sign-up pages.
 */
function showFormMessage(text, isError) {
  const el = document.getElementById('form-message');
  el.textContent = text;
  el.className = 'mb-4 p-3 rounded-lg text-sm ' + (isError ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400');
}

function hideFormMessage() {
  document.getElementById('form-message').className = 'hidden';
}

// "Show" / "Hide" button next to a password box
document.querySelectorAll('[data-show-password]').forEach(function (button) {
  button.addEventListener('click', function () {
    const input = document.getElementById(button.dataset.showPassword);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Hide' : 'Show';
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });
});
