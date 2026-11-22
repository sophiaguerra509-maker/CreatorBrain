const title = document.getElementById('callback-title');
const message = document.getElementById('callback-message');
const errorBox = document.getElementById('callback-error');
const form = document.getElementById('new-password-form');
const back = document.getElementById('back-home');

function showError(text) { errorBox.textContent = text; errorBox.className = 'auth-message error'; }
async function post(path, body) {
  const response = await fetch(`/api/auth/${path}`, { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || 'No pudimos validar el enlace.');
  return data;
}

async function init() {
  const params = new URLSearchParams(location.hash.replace(/^#/,''));
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const type = params.get('type');
  const providerError = params.get('error_description');
  history.replaceState(null, '', location.pathname);
  if (providerError) throw new Error(providerError.replace(/\+/g,' '));
  if (!accessToken || !refreshToken) throw new Error('El enlace está incompleto o ya expiró. Solicita uno nuevo desde CreatorBrain.');
  await post('establish',{accessToken,refreshToken});
  if (type === 'recovery' || type === 'invite') {
    title.textContent = type === 'invite' ? 'Completa tu invitación a CreatorBrain.' : 'Elige una contraseña nueva.';
    message.textContent = type === 'invite'
      ? 'Tu invitación fue validada. Crea una contraseña para activar tu cuenta.'
      : 'El enlace fue validado. Crea una contraseña de al menos 8 caracteres.';
    form.hidden = false;
    return;
  }
  title.textContent = 'Tu cuenta está confirmada.';
  message.textContent = 'Ya puedes entrar a tu espacio de creación.';
  back.hidden = false;
  setTimeout(()=>location.replace('/'),1200);
}

form.addEventListener('submit', async event=>{
  event.preventDefault();
  const password=document.getElementById('new-password').value;
  const confirm=document.getElementById('confirm-password').value;
  if(password!==confirm){showError('Las contraseñas no coinciden.');return;}
  const button=form.querySelector('[type=submit]');button.disabled=true;
  try{
    await post('password',{password});
    title.textContent='Contraseña actualizada.';
    message.textContent='Tu contraseña se guardó. Te llevaremos a CreatorBrain.';
    form.hidden=true;back.hidden=false;setTimeout(()=>location.replace('/'),1200);
  }catch(error){showError(error.message);}
  finally{button.disabled=false;}
});

init().catch(error=>{title.textContent='No pudimos validar el enlace.';message.textContent='Solicita un nuevo enlace desde la pantalla de acceso.';showError(error.message);back.hidden=false;});
