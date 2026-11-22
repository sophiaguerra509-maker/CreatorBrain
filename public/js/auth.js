const screen = document.getElementById('auth-screen');
const message = document.getElementById('auth-message');
const forms = {
  login: document.getElementById('login-form'),
  register: document.getElementById('register-form'),
  recover: document.getElementById('recover-form'),
};
const tabs = [...document.querySelectorAll('.auth-switch [data-auth-mode]')];

function showMessage(text, kind = '') {
  message.textContent = text;
  message.className = `auth-message ${kind}`.trim();
}
function mode(name) {
  for (const [key, form] of Object.entries(forms)) form.hidden = key !== name;
  tabs.forEach(button => {
    const selected = button.dataset.authMode === name && name !== 'recover';
    button.setAttribute('aria-selected', String(selected));
  });
  document.getElementById('auth-title').textContent = name === 'register'
    ? 'Crea tu espacio creativo.'
    : name === 'recover' ? 'Volvamos a entrar.' : 'Tu creatividad merece un lugar propio.';
  showMessage('');
}
function enterApp() {
  screen.hidden = true;
  document.body.classList.add('authenticated');
  window.dispatchEvent(new CustomEvent('creatorbrain:authenticated'));
}
async function send(path, body) {
  const response = await fetch(`/api/auth/${path}`, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'No pudimos completar la solicitud.');
  return data;
}

for (const button of document.querySelectorAll('[data-auth-mode]')) button.addEventListener('click', () => mode(button.dataset.authMode));
document.getElementById('forgot-password').addEventListener('click', () => {
  const current = document.getElementById('login-email').value.trim();
  document.getElementById('recover-email').value = current;
  mode('recover');
});

forms.login.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = forms.login.querySelector('[type=submit]'); submit.disabled = true;
  try {
    const data = await send('login', Object.fromEntries(new FormData(forms.login)));
    if (data.authenticated) enterApp();
    else showMessage('Revisa tu correo para confirmar tu cuenta.');
  } catch (error) { showMessage(error.message, 'error'); }
  finally { submit.disabled = false; }
});

forms.register.addEventListener('submit', async event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(forms.register));
  const submit = forms.register.querySelector('[type=submit]'); submit.disabled = true;
  try {
    const data = await send('register', values);
    if (data.authenticated) enterApp();
    else {
      forms.register.reset();
      mode('login');
      showMessage(data.message || 'Revisa tu correo para confirmar la cuenta.', 'success');
    }
  } catch (error) { showMessage(error.message, 'error'); }
  finally { submit.disabled = false; }
});

forms.recover.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = forms.recover.querySelector('[type=submit]'); submit.disabled = true;
  try {
    const data = await send('recover', Object.fromEntries(new FormData(forms.recover)));
    showMessage(data.message || 'Si existe una cuenta con ese correo, recibirás instrucciones.', 'success');
  } catch (error) { showMessage(error.message, 'error'); }
  finally { submit.disabled = false; }
});

document.getElementById('logout').addEventListener('click', async () => {
  await send('logout', {}).catch(() => {});
  window.location.reload();
});

async function init() {
  try {
    const configResponse = await fetch('/api/auth/config', { credentials: 'same-origin' });
    const config = await configResponse.json();
    if (config.localAvailable) {
      screen.hidden = true;
      document.body.classList.add('authenticated','local-mode');
      document.getElementById('mode-status').hidden = false;
      window.dispatchEvent(new CustomEvent('creatorbrain:authenticated'));
      return;
    }
    screen.hidden = false;
    document.body.classList.remove('authenticated','local-mode');
    const registerTab = document.querySelector('[data-auth-mode="register"]');
    const inviteNote = document.getElementById('invite-only-note');
    if (registerTab) registerTab.hidden = config.registrationEnabled === false;
    if (inviteNote) inviteNote.hidden = config.registrationEnabled !== false;
    if (!config.ready) {
      showMessage('La conexión multiusuario no está lista. No iniciaremos sesión hasta terminar la migración segura.', 'error');
      forms.login.hidden = true; forms.register.hidden = true; forms.recover.hidden = true;
      tabs.forEach(button => { button.hidden = true; });
      return;
    }
    const response = await fetch('/api/auth/session', { credentials: 'same-origin' });
    const data = await response.json();
    if (data.authenticated) enterApp();
  } catch {
    screen.hidden = false;
    showMessage('No pudimos conectar con CreatorBrain. Comprueba que el servidor esté encendido.', 'error');
  }
}
mode('login');
init();
