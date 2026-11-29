import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const user = { id: 'auth-user-123', email: 'creator@example.com', user_metadata: { display_name: 'Creator' } };
const session = { access_token: 'access-token-test', refresh_token: 'refresh-token-test', expires_in: 3600, user };

async function freePort() {
  const s = createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening');
  const port = s.address().port; await new Promise(resolve => s.close(resolve)); return port;
}

async function waitFor(url, child) {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error('CreatorBrain server exited before listening.');
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('CreatorBrain server did not start in time.');
}

test('rutas Auth: login establece cookies HttpOnly, session valida usuario y logout las borra', async () => {
  const provider = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const path = new URL(req.url, 'http://provider').pathname;
    if (path === '/auth/v1/token') {
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(session)); return;
    }
    if (path === '/auth/v1/user') {
      if (req.headers.authorization !== 'Bearer access-token-test') { res.writeHead(401); res.end('{}'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(user)); return;
    }
    if (path === '/auth/v1/logout') { res.writeHead(204); res.end(); return; }
    if (path === '/auth/v1/recover') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
    res.writeHead(404); res.end('{}');
  });
  provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
  const providerPort = provider.address().port;
  const appPort = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, CREATORBRAIN_DATA_BACKEND: 'supabase', PORT: String(appPort), SUPABASE_URL: `http://127.0.0.1:${providerPort}`, SUPABASE_ANON_KEY: 'publishable-test', SITE_URL: `http://127.0.0.1:${appPort}` },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${appPort}`;
  try {
    await waitFor(`${base}/api/auth/config`, child);
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ email: user.email, password: 'test-password-123' }) });
    assert.equal(login.status, 200);
    const setCookies = login.headers.getSetCookie();
    assert.equal(setCookies.length, 2);
    assert.ok(setCookies.every(v => /HttpOnly/.test(v)));
    const cookieHeader = setCookies.map(v => v.split(';')[0]).join('; ');

    const current = await fetch(`${base}/api/auth/session`, { headers: { Cookie: cookieHeader } });
    const currentData = await current.json();
    assert.equal(currentData.authenticated, true);
    assert.equal(currentData.user.id, user.id);

    const logout = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookieHeader }, body: '{}' });
    assert.equal(logout.status, 200);
    assert.ok(logout.headers.getSetCookie().every(v => /Max-Age=0/.test(v)));
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => provider.close(resolve));
  }
});

test('modo Supabase exige sesión y no sirve el JSON compartido', async () => {
  const appPort = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(appPort), CREATORBRAIN_DATA_BACKEND: 'supabase' },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${appPort}`;
  try {
    await waitFor(`${base}/api/auth/config`, child);
    const response = await fetch(`${base}/api/resumen`);
    assert.equal(response.status, 401);
    const body = await response.json();
    assert.match(body.error, /inicia sesión/i);
  } finally { child.kill('SIGTERM'); }
});

test('modo Supabase lee perfil y objetivos desde Postgres con el UUID autenticado', async () => {
  const provider = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://provider');
    if (url.pathname === '/auth/v1/token') {
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(session)); return;
    }
    if (url.pathname === '/auth/v1/user') {
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(user)); return;
    }
    if (url.pathname === '/rest/v1/profiles') {
      assert.equal(req.headers.authorization, 'Bearer access-token-test');
      assert.equal(url.searchParams.get('id'), `eq.${user.id}`);
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify([{ id:user.id,display_name:'Sophia',bio:'',niche:'Lifestyle',social_networks:['Instagram'],posting_frequency:'4 veces por semana',avatar_path:null,preferred_language:'es' }])); return;
    }
    if (url.pathname === '/rest/v1/goals') {
      assert.equal(req.headers.authorization, 'Bearer access-token-test');
      assert.equal(url.searchParams.get('user_id'), `eq.${user.id}`);
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify([{ id:'00000000-0000-4000-8000-000000000010',user_id:user.id,title:'Publicar 3 videos',metric:'Videos',target_value:'3',deadline:'2026-12-31',total_steps:3,created_at:'2026-11-01T00:00:00.000Z' }])); return;
    }
    if (url.pathname === '/rest/v1/goal_steps') {
      assert.equal(req.headers.authorization, 'Bearer access-token-test');
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify([{ id:'00000000-0000-4000-8000-000000000011',goal_id:'00000000-0000-4000-8000-000000000010',position:1,description:'Perforación 1',completed_at:'2026-11-02T00:00:00.000Z' }])); return;
    }
    res.writeHead(404, { 'Content-Type':'application/json' }); res.end(JSON.stringify({message:'not found'}));
  });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  const providerPort=provider.address().port, appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'publishable-test',CREATORBRAIN_DATA_BACKEND:'supabase',SITE_URL:`http://127.0.0.1:${appPort}`},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try {
    await waitFor(`${base}/api/auth/config`,child);
    const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:user.email,password:'test-password-123'})});
    const cookies=login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const profile=await fetch(`${base}/api/perfil`,{headers:{Cookie:cookies}});
    assert.equal(profile.status,200);
    assert.equal((await profile.json()).nombre,'Sophia');
    const goals=await fetch(`${base}/api/objetivos`,{headers:{Cookie:cookies}});
    assert.equal(goals.status,200);
    const list=await goals.json();
    assert.equal(list[0].titulo,'Publicar 3 videos');
    assert.equal(list[0].pasosCompletados,1);
    assert.equal(list[0].porcentaje,33);
  } finally { child.kill('SIGTERM'); await new Promise(resolve=>provider.close(resolve)); }
});

test('modo Supabase entrega hooks comunitarios, likes y autor desde las tablas con RLS', async () => {
  const hookId='00000000-0000-4000-8000-000000000020';
  const provider=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://provider');
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
    if(url.pathname==='/auth/v1/token') return json(session);
    if(url.pathname==='/auth/v1/user') return json(user);
    if(url.pathname==='/rest/v1/hooks') return json([{id:hookId,author_id:'00000000-0000-4000-8000-000000000099',body:'Un hook útil',category:'Educativo',visibility:'public',source:'community',is_hidden:false,views:120,created_at:'2026-11-19T12:00:00.000Z'}]);
    if(url.pathname==='/rest/v1/hook_likes') return json([{hook_id:hookId,user_id:'00000000-0000-4000-8000-000000000098'},{hook_id:hookId,user_id:user.id}]);
    if(url.pathname==='/rest/v1/hook_favorites') return json([{hook_id:hookId}]);
    if(url.pathname==='/rest/v1/hook_reports') return json([]);
    if(url.pathname==='/rest/v1/rpc/public_creator_names') return json([{id:'00000000-0000-4000-8000-000000000099',display_name:'Autora pública'}]);
    json({message:'not found'},404);
  });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  const providerPort=provider.address().port, appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'publishable-test',CREATORBRAIN_DATA_BACKEND:'supabase',SITE_URL:`http://127.0.0.1:${appPort}`},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try{
    await waitFor(`${base}/api/auth/config`,child);
    const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:user.email,password:'test-password-123'})});
    const cookies=login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const response=await fetch(`${base}/api/hooks?vista=explorar`,{headers:{Cookie:cookies}});
    assert.equal(response.status,200);
    const list=await response.json();
    assert.equal(list[0].texto,'Un hook útil');
    assert.equal(list[0].autorNombre,'Autora pública');
    assert.equal(list[0].likes,2);
    assert.equal(list[0].meGusta,true);
    assert.equal(list[0].guardado,true);
    assert.equal(list[0].esMio,false);
  }finally{child.kill('SIGTERM');await new Promise(resolve=>provider.close(resolve));}
});

test('modo Supabase mantiene notas, hilos, calendario y estadísticas en tablas privadas', async () => {
  const noteId='00000000-0000-4000-8000-000000000030', eventId='00000000-0000-4000-8000-000000000031', hookId='00000000-0000-4000-8000-000000000032';
  const provider=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://provider');
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
    if(url.pathname==='/auth/v1/token') return json(session);
    if(url.pathname==='/auth/v1/user') return json(user);
    if(url.pathname==='/rest/v1/brainstorm_notes') return json([{id:noteId,user_id:user.id,body:'Idea privada',x:28,y:45,color:'rosa'}]);
    if(url.pathname==='/rest/v1/brainstorm_threads') return json([{id:'00000000-0000-4000-8000-000000000033',user_id:user.id,note_a:noteId,note_b:'00000000-0000-4000-8000-000000000034'}]);
    if(url.pathname==='/rest/v1/calendar_events') return json([{id:eventId,user_id:user.id,title:'Mi video',event_date:'2026-11-22',format:'Reel',platform:'Instagram',tags:['rutina'],status:'published',hook_id:hookId}]);
    if(url.pathname==='/rest/v1/publication_stats') return json([{event_id:eventId,reach:2000,interactions:180,followers_gained:22}]);
    if(url.pathname==='/rest/v1/hooks') return json([{id:hookId,body:'Inicio potente',visibility:'private'}]);
    if(url.pathname==='/rest/v1/user_activity'&&req.method==='POST') return json([]);
    json({message:'not found'},404);
  });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  const providerPort=provider.address().port, appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'publishable-test',CREATORBRAIN_DATA_BACKEND:'supabase',SITE_URL:`http://127.0.0.1:${appPort}`},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try{
    await waitFor(`${base}/api/auth/config`,child);
    const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:user.email,password:'test-password-123'})});
    const cookies=login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const ideas=await fetch(`${base}/api/ideas`,{headers:{Cookie:cookies}}); const board=await ideas.json();
    assert.equal(board.notas[0].texto,'Idea privada'); assert.equal(board.hilos[0].a,noteId);
    const calendar=await fetch(`${base}/api/publicaciones?red=Instagram`,{headers:{Cookie:cookies}}); const events=await calendar.json();
    assert.equal(events[0].titulo,'Mi video'); assert.equal(events[0].estadisticas.alcance,2000); assert.equal(events[0].hook.texto,'Inicio potente');
  }finally{child.kill('SIGTERM');await new Promise(resolve=>provider.close(resolve));}
});

test('modo Supabase arma el resumen y elimina notificaciones de publicaciones vencidas', async () => {
  const goalId='00000000-0000-4000-8000-000000000040';
  let notifications=[{id:'00000000-0000-4000-8000-000000000043',user_id:user.id,dedupe_key:'pub:old:2026-11-25',message:'Tienes una publicación pronto',kind:'publicacion',is_read:false,created_at:'2026-11-20T08:00:00.000Z'}];
  const provider=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://provider');
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
    if(url.pathname==='/auth/v1/token') return json(session);
    if(url.pathname==='/auth/v1/user') return json(user);
    if(url.pathname==='/rest/v1/profiles') return json([{id:user.id,display_name:'Sophia',niche:'Lifestyle',social_networks:['Instagram'],posting_frequency:'4 veces por semana',avatar_path:null}]);
    if(url.pathname==='/rest/v1/goals') return json([{id:goalId,user_id:user.id,title:'Publicar tres videos',metric:'Videos',target_value:'3',deadline:'2026-12-31',total_steps:3,created_at:'2026-11-01T00:00:00.000Z'}]);
    if(url.pathname==='/rest/v1/goal_steps') return json([{id:'00000000-0000-4000-8000-000000000041',goal_id:goalId,position:1,description:'Paso 1',completed_at:'2026-11-02T00:00:00.000Z'}]);
    if(url.pathname==='/rest/v1/calendar_events') return json([{id:'00000000-0000-4000-8000-000000000042',user_id:user.id,title:'Publicación',event_date:'2026-11-25',status:'planned'}]);
    if(url.pathname==='/rest/v1/hooks') return json([]);
    if(url.pathname==='/rest/v1/notifications' && req.method==='DELETE'){notifications=[];return json([]);}
    if(url.pathname==='/rest/v1/notifications') return json(notifications);
    json({message:'not found'},404);
  });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  const providerPort=provider.address().port, appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'publishable-test',CREATORBRAIN_DATA_BACKEND:'supabase',CREATORBRAIN_TEST_NO_NEWS:'1',SITE_URL:`http://127.0.0.1:${appPort}`},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try{
    await waitFor(`${base}/api/auth/config`,child);
    const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:user.email,password:'test-password-123'})});
    const cookies=login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const response=await fetch(`${base}/api/resumen`,{headers:{Cookie:cookies}});
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.perfil.nombre,'Sophia');
    assert.equal(data.objetivo.pasosCompletados,1);
    assert.equal('chatRestantes' in data,false);
    assert.equal(data.newsletterDisponible,false);
    assert.deepEqual(data.notificaciones,[]);
  }finally{child.kill('SIGTERM');await new Promise(resolve=>provider.close(resolve));}
});

test('el asistente conversacional fue retirado y su API ya no está disponible', async () => {
  const appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),CREATORBRAIN_DATA_BACKEND:'json'},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try {
    await waitFor(`${base}/api/auth/config`,child);
    const response=await fetch(`${base}/api/chat`);
    assert.equal(response.status,404);
  } finally { child.kill('SIGTERM'); }
});

test('modo local no permite registrar ni iniciar sesión sobre el JSON compartido', async () => {
  const appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),CREATORBRAIN_DATA_BACKEND:'json'},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try{
    await waitFor(`${base}/api/auth/config`,child);
    const config=await (await fetch(`${base}/api/auth/config`)).json();
    assert.equal(config.ready,false); assert.equal(config.localAvailable,true);
    const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:user.email,password:'test-password-123'})});
    assert.equal(login.status,503);
  }finally{child.kill('SIGTERM');}
});

test('modo Supabase crea hooks privados/públicos y delega acciones comunitarias en RLS y RPC', async () => {
  const hookId='00000000-0000-4000-8000-000000000060', ownHookId='00000000-0000-4000-8000-000000000061';
  let storedHook=null, liked=false;
  const provider=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://provider'); const chunks=[]; for await(const c of req) chunks.push(c);
    const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):{};
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
    if(url.pathname==='/auth/v1/token') return json(session);
    if(url.pathname==='/auth/v1/user') return json(user);
    if(url.pathname==='/rest/v1/profiles') return json([{id:user.id,display_name:'Sophia'}]);
    if(url.pathname==='/rest/v1/hooks'&&req.method==='POST') {storedHook={id:ownHookId,author_id:user.id,body:body.body,category:body.category,visibility:body.visibility,source:body.source,is_hidden:false,views:0,created_at:'2026-11-20T10:00:00.000Z'};return json([storedHook],201);}
    if(url.pathname==='/rest/v1/hooks') { if(url.searchParams.get('id')===`eq.${hookId}`) return json([{id:hookId,author_id:'00000000-0000-4000-8000-000000000099',body:'Hook público',category:'Educativo',visibility:'public',source:'community',is_hidden:false,views:100,created_at:'2026-11-19T10:00:00.000Z'}]); if(url.searchParams.get('id')===`eq.${ownHookId}`) return json(storedHook?[storedHook]:[]); return json([]); }
    if(url.pathname==='/rest/v1/hook_likes'&&req.method==='POST'){liked=true;return json([]);}
    if(url.pathname==='/rest/v1/hook_likes') return json(liked?[{hook_id:ownHookId,user_id:user.id}]:[]);
    if(url.pathname==='/rest/v1/hook_favorites') return json([]);
    if(url.pathname==='/rest/v1/hook_reports') return json([]);
    if(url.pathname==='/rest/v1/rpc/public_creator_names') return json([{id:user.id,display_name:'Sophia'},{id:'00000000-0000-4000-8000-000000000099',display_name:'Otra creadora'}]);
    if(url.pathname==='/rest/v1/rpc/increment_public_hook_view') return json(101);
    if(url.pathname==='/rest/v1/rpc/report_public_hook') return json({reports:1,hidden:false});
    json({message:'not found'},404);
  });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  const providerPort=provider.address().port, appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'publishable-test',CREATORBRAIN_DATA_BACKEND:'supabase',SITE_URL:`http://127.0.0.1:${appPort}`},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try{
    await waitFor(`${base}/api/auth/config`,child);
    const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:user.email,password:'test-password-123'})});
    const cookies=login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const created=await fetch(`${base}/api/hooks`,{method:'POST',headers:{Cookie:cookies,'Content-Type':'application/json',Origin:base},body:JSON.stringify({texto:'Hook de prueba',categoria:'Educativo',visibilidad:'publico'})});
    assert.equal(created.status,200); const createdData=await created.json(); assert.equal(createdData.visibilidad,'publico');
    const likedResponse=await fetch(`${base}/api/hooks/${ownHookId}/like`,{method:'POST',headers:{Cookie:cookies,Origin:base}});
    assert.equal((await likedResponse.json()).meGusta,true);
    const viewed=await fetch(`${base}/api/hooks/${hookId}/vista`,{method:'POST',headers:{Cookie:cookies,Origin:base}});
    assert.equal((await viewed.json()).vistas,101);
    const report=await fetch(`${base}/api/hooks/${hookId}/reporte`,{method:'POST',headers:{Cookie:cookies,'Content-Type':'application/json',Origin:base},body:JSON.stringify({motivo:'spam',comentario:'No corresponde'})});
    assert.deepEqual(await report.json(),{ok:true,oculto:false});
  }finally{child.kill('SIGTERM');await new Promise(resolve=>provider.close(resolve));}
});

test('dos cuentas usan su propio UUID y el servidor ignora user_id enviado por el navegador', async () => {
  const users={
    'one@example.com':{id:'00000000-0000-4000-8000-000000000071',email:'one@example.com',user_metadata:{display_name:'Cuenta Uno'}},
    'two@example.com':{id:'00000000-0000-4000-8000-000000000072',email:'two@example.com',user_metadata:{display_name:'Cuenta Dos'}},
  };
  const sessions={
    'one@example.com':{access_token:'token-one',refresh_token:'refresh-one',expires_in:3600,user:users['one@example.com']},
    'two@example.com':{access_token:'token-two',refresh_token:'refresh-two',expires_in:3600,user:users['two@example.com']},
  };
  const notes=[];
  const provider=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://provider');const chunks=[];for await(const c of req)chunks.push(c);
    const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):{};
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
    if(url.pathname==='/auth/v1/token') return json(sessions[body.email]);
    if(url.pathname==='/auth/v1/user') {const token=(req.headers.authorization||'').replace('Bearer ','');const u=Object.values(users).find(x=>sessions[x.email].access_token===token);return u?json(u):json({message:'invalid'},401);}
    if(url.pathname==='/rest/v1/brainstorm_notes'&&req.method==='POST'){
      const token=(req.headers.authorization||'').replace('Bearer ','');const u=Object.values(users).find(x=>sessions[x.email].access_token===token);
      assert.equal(body.user_id,u.id,'el servidor debe derivar user_id del token, no del cuerpo');
      const note={id:`note-${notes.length+1}`,user_id:body.user_id,body:body.body,x:body.x,y:body.y,color:body.color};notes.push(note);return json([note],201);
    }
    if(url.pathname==='/rest/v1/brainstorm_notes') {const token=(req.headers.authorization||'').replace('Bearer ','');const u=Object.values(users).find(x=>sessions[x.email].access_token===token);return json(notes.filter(n=>n.user_id===u.id));}
    if(url.pathname==='/rest/v1/brainstorm_threads') return json([]);
    json({message:'not found'},404);
  });
  provider.listen(0,'127.0.0.1');await once(provider,'listening');
  const providerPort=provider.address().port,appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'publishable-test',CREATORBRAIN_DATA_BACKEND:'supabase',SITE_URL:`http://127.0.0.1:${appPort}`},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try{
    await waitFor(`${base}/api/auth/config`,child);
    const cookieFor=async email=>{const r=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email,password:'test-password-123'})});return r.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');};
    const cookieOne=await cookieFor('one@example.com'),cookieTwo=await cookieFor('two@example.com');
    await fetch(`${base}/api/ideas`,{method:'POST',headers:{Cookie:cookieOne,'Content-Type':'application/json',Origin:base},body:JSON.stringify({texto:'Idea uno',user_id:users['two@example.com'].id})});
    await fetch(`${base}/api/ideas`,{method:'POST',headers:{Cookie:cookieTwo,'Content-Type':'application/json',Origin:base},body:JSON.stringify({texto:'Idea dos',user_id:users['one@example.com'].id})});
    const boardOne=await (await fetch(`${base}/api/ideas`,{headers:{Cookie:cookieOne}})).json();
    const boardTwo=await (await fetch(`${base}/api/ideas`,{headers:{Cookie:cookieTwo}})).json();
    assert.deepEqual(boardOne.notas.map(n=>n.texto),['Idea uno']);
    assert.deepEqual(boardTwo.notas.map(n=>n.texto),['Idea dos']);
  }finally{child.kill('SIGTERM');await new Promise(resolve=>provider.close(resolve));}
});

test('Punch Cards guardan los pasos definidos y perforan el siguiente paso sin perder la lista', async () => {
  const goalId='00000000-0000-4000-8000-000000000050';
  const goal={id:goalId,user_id:user.id,title:'Llegar a 100 seguidores',metric:'seguidores',target_value:'100',deadline:'2028-01-13',total_steps:3,punch_shape:'circle',created_at:'2026-11-22T00:00:00.000Z'};
  const rows=[];
  const provider=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://provider');
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
    if(url.pathname==='/auth/v1/token') return json(session);
    if(url.pathname==='/auth/v1/user') return json(user);
    if(url.pathname==='/rest/v1/goals'&&req.method==='GET') return json(rows.length?[goal]:[]);
    if(url.pathname==='/rest/v1/goals'&&req.method==='POST') { rows.push(goal); return json([goal]); }
    if(url.pathname==='/rest/v1/goal_steps'&&req.method==='GET') return json(rows.length?rows.filter(r=>r.goal_id===goalId && r.position).map(r=>r.step):[]);
    if(url.pathname==='/rest/v1/goal_steps'&&req.method==='POST') {
      const chunks=[];for await(const c of req)chunks.push(c);const body=JSON.parse(Buffer.concat(chunks).toString());
      const items=(Array.isArray(body)?body:[body]).map((item,index)=>({id:`step-${item.position||index+1}`,goal_id:item.goal_id,position:item.position,description:item.description,completed_at:item.completed_at||null}));
      rows.push(...items.map(step=>({goal_id:goalId,position:step.position,step})));return json(items);
    }
    if(url.pathname==='/rest/v1/goal_steps'&&req.method==='PATCH') {
      const chunks=[];for await(const c of req)chunks.push(c);const patch=JSON.parse(Buffer.concat(chunks).toString());
      const id=url.searchParams.get('id')?.replace('eq.','');const found=rows.find(r=>r.step?.id===id);
      if(found) found.step={...found.step,...patch};return json(found?[found.step]:[]);
    }
    json({message:`not found ${req.method} ${url.pathname}`},404);
  });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  const providerPort=provider.address().port, appPort=await freePort();
  const child=spawn(process.execPath,['server.js'],{cwd:process.cwd(),env:{...process.env,PORT:String(appPort),SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'publishable-test',CREATORBRAIN_DATA_BACKEND:'supabase',SITE_URL:`http://127.0.0.1:${appPort}`},stdio:'ignore'});
  const base=`http://127.0.0.1:${appPort}`;
  try {
    await waitFor(`${base}/api/auth/config`,child);
    const login=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:user.email,password:'test-password-123'})});
    const cookies=login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
    const created=await fetch(`${base}/api/objetivos`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:cookies},body:JSON.stringify({titulo:'Llegar a 100 seguidores',meta:'100',metrica:'seguidores',plazo:'2028-01-13',totalPasos:3,pasosPlan:['Definir nicho','Publicar tres reels','Revisar métricas']})});
    assert.equal(created.status,200);
    const data=await created.json();
    assert.deepEqual(data.pasosPlan.map(s=>s.descripcion),['Definir nicho','Publicar tres reels','Revisar métricas']);
    assert.equal(data.pasosCompletados,0);
    const punched=await fetch(`${base}/api/objetivos/${goalId}/pasos`,{method:'POST',headers:{Origin:base,Cookie:cookies}});
    assert.equal(punched.status,200);
    const after=await punched.json();
    assert.equal(after.pasosCompletados,1);
    assert.equal(after.pasosPlan[0].completado,true);
    assert.equal(after.pasosPlan[1].descripcion,'Publicar tres reels');
  } finally { child.kill('SIGTERM'); await new Promise(resolve=>provider.close(resolve)); }
});

test('beta privada informa que el registro está cerrado y rechaza altas públicas', async () => {
  const appPort = await freePort();
  const provider = createServer((req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{}');
  });
  provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
  const providerPort = provider.address().port;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(appPort), CREATORBRAIN_DATA_BACKEND: 'supabase', ALLOW_PUBLIC_SIGNUPS: 'false', SUPABASE_URL: `http://127.0.0.1:${providerPort}`, SUPABASE_ANON_KEY: 'publishable-test', SITE_URL: `http://127.0.0.1:${appPort}` },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${appPort}`;
  try {
    await waitFor(`${base}/api/auth/config`, child);
    const config = await (await fetch(`${base}/api/auth/config`)).json();
    assert.equal(config.registrationEnabled, false);
    const response = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ email: 'new@example.com', password: 'test-password-123', displayName: 'Invitada' }) });
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /beta privada/i);
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => provider.close(resolve));
  }
});
