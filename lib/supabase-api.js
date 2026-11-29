import { validateGoalPlan } from "./goal-steps.js";
import { validarTextoObligatorio as text, validarEntero as integer, validarOpcion as inList, validarFechaISO as validDate, normalizarTexto as normalize } from "./validaciones.js";

const CATEGORIAS = ['Alimentos','Belleza','Lifestyle','Educativo','Humor','Tutorial','Salud','Arte'];
const NEWS_CATEGORIAS = ['Plataformas','Formatos','Economía creator','IA y herramientas','Algoritmos','Marcas y colaboraciones','Comunidad','Tendencias globales'];
const FORMATOS = ['Reel','Carrusel','Historia','Post','TikTok','Video'];
const REDES = ['Instagram','TikTok','YouTube'];
const MOTIVOS = ['inapropiado','spam','ofensivo','otro'];
const COLORES = ['amarillo','rosa','celeste'];
const MAX_OBJETIVOS = 5;
const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };
const today = () => new Date().toISOString().slice(0,10);
const inFilter = ids => `in.(${ids.join(',')})`;
const first = rows => Array.isArray(rows) ? rows[0] || null : rows;
const mapVisibility = v => v === 'public' ? 'publico' : 'privado';
const mapStatus = v => ({ planned:'programada', published:'publicada', draft:'borrador' })[v] || 'programada';

async function getProfile(db, user) {
  let row = first(await db.select('profiles',{select:'*',id:`eq.${user.id}`,limit:1}));
  if (!row) row = first(await db.upsert('profiles',{id:user.id,display_name:user.displayName || ''},'id'));
  let foto = null;
  if (row.avatar_path) {
    try { foto = await db.storageSignedUrl('profile-photos',row.avatar_path,86400); } catch { foto = null; }
  }
  return { id:row.id,nombre:row.display_name || '',correo:user.email || '',nicho:row.niche || '',redes:row.social_networks || [],frecuencia:row.posting_frequency || '',foto };
}

async function getGoals(db, userId) {
  const goals = await db.select('goals',{select:'*',user_id:`eq.${userId}`,order:'created_at.asc'});
  if (!goals.length) return [];
  const steps = await db.select('goal_steps',{select:'*',goal_id:inFilter(goals.map(g=>g.id)),order:'position.asc'});
  return goals.map(g => {
    const ownSteps = steps.filter(s=>s.goal_id===g.id).sort((a,b)=>a.position-b.position);
    const total = Number.isInteger(Number(g.total_steps)) && Number(g.total_steps) > 0 ? Number(g.total_steps) : 10;
    const byPosition = new Map(ownSteps.map(s=>[Number(s.position),s]));
    const planSteps = Array.from({length:total},(_,index)=>{
      const position=index+1, row=byPosition.get(position);
      const legacyDescription = row?.description && !/^Perforación completada #\d+$/i.test(row.description) ? row.description : `Paso ${position}`;
      return { id:row?.id || null, objetivoId:g.id, posicion:position, descripcion:legacyDescription, completado:Boolean(row?.completed_at), fecha:row?.completed_at || null };
    });
    const completed = ownSteps.filter(s=>Boolean(s.completed_at));
    const count = Math.min(total, completed.length);
    return { id:g.id,usuarioId:g.user_id,titulo:g.title,metrica:g.metric,meta:g.target_value,plazo:g.deadline,totalPasos:total,creado:g.created_at,
      pasos:completed.slice(0, total).map(s=>({id:s.id,objetivoId:g.id,posicion:s.position,fecha:s.completed_at})),pasosPlan:planSteps,pasosCompletados:count,porcentaje:Math.min(100,Math.round(count/total*100)) };
  });
}

async function getHookDtos(db, hooks, user) {
  if (!hooks.length) return [];
  const ids = hooks.map(h=>h.id);
  const [likes,favorites,reports,names,ownProfile] = await Promise.all([
    db.select('hook_likes',{select:'hook_id,user_id',hook_id:inFilter(ids)}),
    db.select('hook_favorites',{select:'hook_id',user_id:`eq.${user.id}`,hook_id:inFilter(ids)}),
    db.select('hook_reports',{select:'hook_id',reporter_id:`eq.${user.id}`,hook_id:inFilter(ids)}),
    db.rpc('public_creator_names',{user_ids:[...new Set(hooks.map(h=>h.author_id))]}).catch(()=>[]),
    hooks.some(h=>h.author_id===user.id) ? first(await db.select('profiles',{select:'id,display_name',id:`eq.${user.id}`,limit:1})) : null,
  ]);
  const nameById = new Map((names || []).map(p=>[p.id,p.display_name]));
  if(ownProfile?.display_name) nameById.set(user.id,ownProfile.display_name);
  return hooks.map(h=>({
    id:h.id,texto:h.body,categoria:h.category,autorId:h.author_id,fecha:h.created_at,visibilidad:mapVisibility(h.visibility),
    origen:h.source==='personal'?'calendario':'banco',oculto:h.is_hidden,vistas:h.views,
    autorNombre:nameById.get(h.author_id) || (h.author_id===user.id ? user.displayName : 'Anónimo'),
    likes:likes.filter(x=>x.hook_id===h.id).length,
    meGusta:likes.some(x=>x.hook_id===h.id && x.user_id===user.id),
    guardado:favorites.some(x=>x.hook_id===h.id),reportado:reports.some(x=>x.hook_id===h.id),esMio:h.author_id===user.id,
  }));
}

async function getPublications(db,userId,query) {
  const filters={select:'*',user_id:`eq.${userId}`,order:'event_date.asc'};
  const red=query.get('red'), formato=query.get('formato'), etiqueta=query.get('etiqueta'), desde=query.get('desde'), hasta=query.get('hasta');
  if (desde) validDate(desde, 'La fecha inicial');
  if (hasta) validDate(hasta, 'La fecha final');
  if (desde && hasta && desde > hasta) fail(400, 'La fecha inicial no puede ser posterior a la fecha final.');
  if(red) filters.platform=`eq.${red}`;
  if(formato) filters.format=`eq.${formato}`;
  if(desde) filters.event_date=`gte.${desde}`;
  if(hasta) filters.and=`(event_date.lte.${hasta})`;
  let rows=await db.select('calendar_events',filters);
  if(etiqueta) rows=rows.filter(p=>(p.tags||[]).includes(etiqueta));
  if(!rows.length) return [];
  const ids=rows.map(p=>p.id);
  const hookIds=[...new Set(rows.map(p=>p.hook_id).filter(Boolean))];
  const [stats,hooks]=await Promise.all([
    db.select('publication_stats',{select:'*',event_id:inFilter(ids)}),
    hookIds.length ? db.select('hooks',{select:'id,body,visibility',id:inFilter(hookIds)}) : Promise.resolve([]),
  ]);
  const statsById=new Map(stats.map(s=>[s.event_id,s]));
  const hooksById=new Map(hooks.map(h=>[h.id,h]));
  return rows.map(p=>{
    const h=hooksById.get(p.hook_id);
    const s=statsById.get(p.id);
    return {id:p.id,usuarioId:p.user_id,fecha:p.event_date,titulo:p.title,formato:p.format,red:p.platform,etiquetas:p.tags||[],hookId:p.hook_id,estado:mapStatus(p.status),
      hook:h?{id:h.id,texto:h.body,visibilidad:mapVisibility(h.visibility)}:null,
      estadisticas:s?{publicacionId:p.id,alcance:s.reach,interacciones:s.interactions,seguidores:s.followers_gained}:null};
  });
}

async function saveCalendarEvent(db,user,body,existing=null) {
  let hookId=null;
  if(body.hookNuevo){
    const hookText=text(body.hookNuevo,'hook',120);
    const visible=await db.select('hooks',{select:'id,body',author_id:`eq.${user.id}`});
    if(visible.some(h=>normalize(h.body)===normalize(hookText))) fail(409,'Ese hook ya existe; elígelo del banco.');
    const created=first(await db.insert('hooks',{author_id:user.id,body:hookText,category:inList(body.hookCategoria??'Lifestyle',CATEGORIAS,'La categoría del hook'),visibility:'private',source:'personal',is_hidden:false,views:0}));
    hookId=created.id;
  }else if(Object.hasOwn(body,'hookId') && body.hookId===null){
    hookId=null;
  }else if(body.hookId){
    const h=first(await db.select('hooks',{select:'id,author_id,visibility,is_hidden',id:`eq.${body.hookId}`,limit:1}));
    if(!h || h.is_hidden || (h.visibility==='private' && h.author_id!==user.id)) fail(404,'No encontramos ese hook.');
    hookId=h.id;
  }else if(existing?.hook_id) hookId=existing.hook_id;
  const tags=Array.isArray(body.etiquetas)?[...new Set(body.etiquetas.map(e=>String(e).trim().toLowerCase().replace(/^#/,'')).filter(Boolean))].slice(0,6):existing?.tags||[];
  return {event_date:validDate(body.fecha??existing?.event_date,'La fecha'),title:text(body.titulo??existing?.title,'título',60),format:inList(body.formato??existing?.format,FORMATOS,'El formato'),platform:inList(body.red??existing?.platform,REDES,'La red'),tags,hook_id:hookId,status:body.estado==='publicada'?'published':(existing?.status==='published' && body.estado===undefined?'published':'planned')};
}

async function ensureUpcomingNotifications(db,userId,events) {
  const now=new Date(`${today()}T00:00:00`);
  const tomorrow=new Date(now);
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  const allowedDates=new Set([now.toISOString().slice(0,10),tomorrow.toISOString().slice(0,10)]);
  const upcoming=events.filter(e=>e.status==='planned' && allowedDates.has(e.event_date));
  const validKeys=new Set(upcoming.map(e=>`pub:${e.id}:${e.event_date}`));

  // Limpiar avisos antiguos o cuyo evento ya no está programado para hoy/mañana.
  const existing=await db.select('notifications',{select:'id,dedupe_key',user_id:`eq.${userId}`,kind:'eq.publicacion'});
  for(const notification of existing){
    if(!validKeys.has(notification.dedupe_key)){
      await db.delete('notifications',{id:`eq.${notification.id}`,user_id:`eq.${userId}`});
    }
  }

  for(const event of upcoming){
    const key=`pub:${event.id}:${event.event_date}`;
    const exists=existing.some(n=>n.dedupe_key===key);
    if(exists) continue;
    const days=Math.round((new Date(`${event.event_date}T00:00:00Z`)-now)/86400000);
    await db.insert('notifications',{user_id:userId,dedupe_key:key,message:days===0?`Hoy publicas "${event.title}"`:`Mañana publicas "${event.title}"`,kind:'publicacion',is_read:false}).catch(()=>{});
  }
}

async function getIdeaBoard(db,userId) {
  const notes=await db.select('brainstorm_notes',{select:'*',user_id:`eq.${userId}`,order:'created_at.asc'});
  if(!notes.length) return {notas:[],hilos:[]};
  const threads=await db.select('brainstorm_threads',{select:'*',user_id:`eq.${userId}`});
  return {notas:notes.map(n=>({id:n.id,usuarioId:n.user_id,texto:n.body,x:Number(n.x),y:Number(n.y),color:n.color})),hilos:threads.map(t=>({id:t.id,a:t.note_a,b:t.note_b}))};
}

function syntheticDb(profile,goals,publications,stats,hooks,trends) {
  return {
    perfiles:[{id:profile.id,nombre:profile.nombre,nicho:profile.nicho}],
    objetivos:goals.map(g=>({id:g.id,usuarioId:g.usuarioId,titulo:g.titulo,metrica:g.metrica,meta:g.meta,plazo:g.plazo,totalPasos:g.totalPasos,creado:g.creado})),
    pasos_objetivo:goals.flatMap(g=>g.pasos.map(p=>({id:p.id,objetivoId:g.id,posicion:p.posicion,fecha:p.fecha}))),
    publicaciones:publications.map(p=>({id:p.id,usuarioId:p.usuarioId,fecha:p.fecha,titulo:p.titulo,formato:p.formato,estado:p.estado})),
    estadisticas:stats.map(s=>({publicacionId:s.event_id,alcance:s.reach,interacciones:s.interactions,seguidores:s.followers_gained})),
    hooks:hooks.map(h=>({id:h.id,texto:h.body,categoria:h.category,visibilidad:h.visibility==='public'?'publico':'privado',oculto:h.is_hidden,vistas:h.views})),
    tendencias:(trends?.tendencias||[]).map(t=>({categoria:t.categoria,titulo:t.titulo,resumen:t.resumen,estado:'publicada',semana:today()})),
  };
}

export async function handleSupabaseApi(method,path,body,query,ctx,extras={}) {
  const db=ctx.supabase, user=ctx.user, uid=user.id;
  if(method==='GET' && path==='/api/resumen'){
    const month=today().slice(0,7);
    const monthStart=`${month}-01`;
    const nextMonth=new Date(`${monthStart}T00:00:00Z`); nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
    const monthEnd=nextMonth.toISOString().slice(0,10);
    const tomorrow=new Date(`${today()}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
    const tomorrowISO=tomorrow.toISOString().slice(0,10);
    const [perfil,objetivos,events,upcomingEvents,hooks,trends]=await Promise.all([
      getProfile(db,user),getGoals(db,uid),db.select('calendar_events',{select:'*',user_id:`eq.${uid}`,and:`(event_date.gte.${monthStart},event_date.lt.${monthEnd})`}),
      db.select('calendar_events',{select:'*',user_id:`eq.${uid}`,status:'eq.planned',and:`(event_date.gte.${today()},event_date.lte.${tomorrowISO})`}),
      db.select('hooks',{select:'*',visibility:'eq.public',is_hidden:'eq.false',order:'created_at.desc',limit:20}),
      extras.getTrends?.(),
    ]);
    await ensureUpcomingNotifications(db,uid,upcomingEvents);
    const freshNotifs=await db.select('notifications',{select:'*',user_id:`eq.${uid}`,order:'created_at.desc',limit:20});
    const hookDtos=await getHookDtos(db,hooks,user);
    const sorted=hookDtos.sort((a,b)=>b.likes-a.likes||b.vistas-a.vistas).slice(0,2);
    const goal=objetivos[0]||null;
    return {hoy:today(),perfil,objetivo:goal,totalObjetivos:objetivos.length,diasConPublicacion:[...new Set(events.filter(e=>e.event_date.startsWith(month)).map(e=>e.event_date))],hooks:sorted,notificaciones:freshNotifs.map(n=>({id:n.id,aviso:n.message,fecha:n.created_at,leido:n.is_read,tipo:n.kind})),tendencias:trends?.tendencias?.slice(0,2)||[],newsletterDisponible:Boolean(trends)};
  }
  if(method==='GET' && path==='/api/perfil') return getProfile(db,user);
  if(method==='PUT' && path==='/api/perfil'){
    const current=first(await db.select('profiles',{select:'*',id:`eq.${uid}`,limit:1}));
    const patch={display_name:text(body.nombre,'nombre',60),niche:text(body.nicho,'nicho',60),posting_frequency:text(body.frecuencia,'frecuencia',40)};
    if(!Array.isArray(body.redes)||!body.redes.length) fail(400,'Elige al menos una red social.');
    patch.social_networks=body.redes.map(r=>inList(r,REDES,'La red'));
    if(typeof body.foto==='string' && body.foto.startsWith('data:image/')){
      const match=body.foto.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if(!match) fail(400,'La foto debe ser JPG, PNG o WebP.');
      const bytes=Buffer.from(match[2],'base64'); if(bytes.length>2*1024*1024) fail(400,'La foto debe pesar máximo 2 MB.');
      const ext=match[1]==='jpeg'?'jpg':match[1];
      const objectPath=`${uid}/avatar.${ext}`;
      await db.storageUpload('profile-photos',objectPath,bytes,`image/${match[1]}`);
      patch.avatar_path=objectPath;
      if(current?.avatar_path && current.avatar_path!==objectPath) await db.storageRemove('profile-photos',current.avatar_path).catch(()=>{});
    } else if(body.foto===null && current?.avatar_path){
      await db.storageRemove('profile-photos',current.avatar_path).catch(()=>{});
      patch.avatar_path=null;
    } else if(body.foto!==undefined && body.foto!==null && typeof body.foto!=='string') {
      fail(400,'La foto debe ser JPG, PNG o WebP.');
    }
    const saved = first(await db.upsert('profiles',{id:uid,...patch},'id'));
    if (!saved) fail(500,'No pudimos confirmar el guardado de tu perfil. Intenta nuevamente.');
    return getProfile(db,user);
  }
  if(method==='GET' && path==='/api/objetivos') return getGoals(db,uid);
  const goalMatch=path.match(/^\/api\/objetivos\/([^/]+)(?:\/pasos(?:\/ultimo)?|\/plan)?$/);
  if(goalMatch){
    const goalId=decodeURIComponent(goalMatch[1]);
    if(method==='POST' && path===`/api/objetivos/${goalId}/pasos`){
      const g=(await getGoals(db,uid)).find(x=>x.id===goalId); if(!g) fail(404,'No encontramos ese objetivo.');
      const next=g.pasosPlan.find(step=>!step.completado); if(!next) fail(409,'Este objetivo ya tiene todos sus pasos completados.');
      const completedAt=new Date().toISOString();
      if(next.id) await db.update('goal_steps',{id:`eq.${next.id}`},{completed_at:completedAt});
      else await db.insert('goal_steps',{goal_id:goalId,position:next.posicion,description:next.descripcion,completed_at:completedAt});
      return (await getGoals(db,uid)).find(x=>x.id===goalId);
    }
    if(method==='DELETE' && path===`/api/objetivos/${goalId}/pasos/ultimo`){
      const g=(await getGoals(db,uid)).find(x=>x.id===goalId); if(!g) fail(404,'No encontramos ese objetivo.');
      const last=g.pasos.at(-1); if(!last) fail(409,'No hay pasos perforados para deshacer.');
      await db.update('goal_steps',{id:`eq.${last.id}`},{completed_at:null}); return (await getGoals(db,uid)).find(x=>x.id===goalId);
    }
    if(method==='PUT' && path===`/api/objetivos/${goalId}/plan`){
      const g=(await getGoals(db,uid)).find(x=>x.id===goalId); if(!g) fail(404,'No encontramos ese objetivo.');
      const descriptions=validateGoalPlan(body.pasosPlan,g.totalPasos);
      const current=await db.select('goal_steps',{select:'*',goal_id:`eq.${goalId}`,order:'position.asc'});
      for(let index=0;index<descriptions.length;index++){
        const position=index+1, existing=current.find(step=>Number(step.position)===position);
        if(existing) await db.update('goal_steps',{id:`eq.${existing.id}`},{description:descriptions[index]});
        else await db.insert('goal_steps',{goal_id:goalId,position,description:descriptions[index],completed_at:null});
      }
      return (await getGoals(db,uid)).find(x=>x.id===goalId);
    }
    if(method==='PUT' && path===`/api/objetivos/${goalId}`){
      const g=(await getGoals(db,uid)).find(x=>x.id===goalId); if(!g) fail(404,'No encontramos ese objetivo.');
      const plazo=validDate(body.plazo??g.plazo,'El plazo'); if(plazo<today()) fail(400,'El plazo debe ser una fecha futura.');
      const total=integer(body.totalPasos??g.totalPasos,'El número de pasos',3,12); if(total<g.pasos.length) fail(400,`Ya perforaste ${g.pasos.length} pasos; el total no puede ser menor.`);
      const patch={title:text(body.titulo??g.titulo,'objetivo',80),metric:text(body.metrica??g.metrica,'métrica',40),target_value:text(String(body.meta??g.meta),'meta',20),deadline:plazo,total_steps:total};
      const updated=first(await db.update('goals',{id:`eq.${goalId}`,user_id:`eq.${uid}`},patch)); if(!updated) fail(404,'No encontramos ese objetivo.');
      return (await getGoals(db,uid)).find(x=>x.id===goalId);
    }
    if(method==='DELETE' && path===`/api/objetivos/${goalId}`){
      const deleted=await db.delete('goals',{id:`eq.${goalId}`,user_id:`eq.${uid}`}); if(!deleted.length) fail(404,'No encontramos ese objetivo.'); return {ok:true};
    }
  }
  if(method==='POST' && path==='/api/objetivos'){
    const existing=await getGoals(db,uid); if(existing.length>=MAX_OBJETIVOS) fail(409,'Ya tienes 5 objetivos activos. Completa o elimina uno para crear otro.');
    const plazo=validDate(body.plazo,'El plazo'); if(plazo<today()) fail(400,'El plazo debe ser una fecha futura.');
    const total=integer(body.totalPasos,'El número de pasos',3,12);
    const descriptions=validateGoalPlan(body.pasosPlan,total);
    const created=first(await db.insert('goals',{user_id:uid,title:text(body.titulo,'objetivo',80),metric:text(body.metrica,'métrica',40),target_value:text(String(body.meta??''),'meta',20),deadline:plazo,total_steps:total,punch_shape:'circle'}));
    try {
      await db.insert('goal_steps',descriptions.map((description,index)=>({goal_id:created.id,position:index+1,description,completed_at:null})));
    } catch(error) {
      await db.delete('goals',{id:`eq.${created.id}`,user_id:`eq.${uid}`}).catch(()=>{});
      throw error;
    }
    return (await getGoals(db,uid)).find(x=>x.id===created.id);
  }
  if(method==='GET' && path==='/api/hooks'){
    const view=query.get('vista')||'explorar', category=query.get('categoria'), order=query.get('orden')||'fecha';
    let hooks=[];
    if(view==='mios') hooks=await db.select('hooks',{select:'*',author_id:`eq.${uid}`,order:'created_at.desc'});
    else if(view==='guardados'){
      const favs=await db.select('hook_favorites',{select:'hook_id',user_id:`eq.${uid}`});
      if(favs.length) hooks=await db.select('hooks',{select:'*',id:inFilter(favs.map(f=>f.hook_id))});
    }else hooks=await db.select('hooks',{select:'*',visibility:'eq.public',is_hidden:'eq.false',order:'created_at.desc'});
    if(category&&CATEGORIAS.includes(category)) hooks=hooks.filter(h=>h.category===category);
    const dtos=await getHookDtos(db,hooks,user);
    const sort={vistas:(a,b)=>b.vistas-a.vistas,likes:(a,b)=>b.likes-a.likes,fecha:(a,b)=>b.fecha.localeCompare(a.fecha)};
    return dtos.sort(sort[order]||sort.fecha);
  }
  if(method==='POST' && path==='/api/hooks'){
    const hookText=text(body.texto,'hook',120), category=inList(body.categoria,CATEGORIAS,'La categoría');
    const ownHooks=await db.select('hooks',{select:'body',author_id:`eq.${uid}`});
    if(ownHooks.some(h=>normalize(h.body)===normalize(hookText))) fail(409,'Ese hook ya existe en el banco.');
    const visibility=inList(body.visibilidad??'privado',['publico','privado'],'La visibilidad');
    const h=first(await db.insert('hooks',{author_id:uid,body:hookText,category,visibility:visibility==='publico'?'public':'private',source:body.origen==='calendario'?'personal':'community',is_hidden:false,views:0}));
    return (await getHookDtos(db,[h],user))[0];
  }
  const hookMatch=path.match(/^\/api\/hooks\/([^/]+)(?:\/(like|guardar|vista|reporte))?$/);
  if(hookMatch){
    const hookId=decodeURIComponent(hookMatch[1]), action=hookMatch[2]||'';
    const h=first(await db.select('hooks',{select:'*',id:`eq.${hookId}`,limit:1})); if(!h) fail(404,'No encontramos ese hook.');
    if(method==='GET'&&!action) return (await getHookDtos(db,[h],user))[0];
    if(method==='PUT'&&!action){ if(h.author_id!==uid) fail(403,'Solo la persona autora puede cambiar la visibilidad.'); const v=inList(body.visibilidad,['publico','privado'],'La visibilidad'); await db.update('hooks',{id:`eq.${hookId}`,author_id:`eq.${uid}`},{visibility:v==='publico'?'public':'private'}); return (await getHookDtos(db,[{...h,visibility:v==='publico'?'public':'private'}],user))[0]; }
    if(method==='DELETE'&&!action){
      // Solo la autora o el autor puede borrar, y únicamente hooks privados: los públicos pertenecen también a la comunidad (likes, favoritos de otras personas).
      if(h.author_id!==uid) fail(403,'Solo la persona autora puede eliminar este hook.');
      if(h.visibility!=='private') fail(409,'Solo puedes eliminar hooks privados. Si quieres borrarlo, hazlo privado primero.');
      const linked=await db.select('calendar_events',{select:'id',hook_id:`eq.${hookId}`,user_id:`eq.${uid}`});
      const deleted=await db.delete('hooks',{id:`eq.${hookId}`,author_id:`eq.${uid}`,visibility:'eq.private'});
      if(!deleted.length) fail(404,'No encontramos ese hook.');
      // Likes, favoritos y reportes se borran por cascada; las publicaciones del calendario conservan todo menos el hook (on delete set null).
      return {ok:true,publicacionesDesvinculadas:linked.length};
    }
    if(action==='like'&&method==='POST'){ if(h.visibility!=='public'||h.is_hidden) fail(404,'No encontramos ese hook.'); await db.upsert('hook_likes',{user_id:uid,hook_id:hookId},'user_id,hook_id'); return (await getHookDtos(db,[h],user))[0]; }
    if(action==='like'&&method==='DELETE'){ await db.delete('hook_likes',{user_id:`eq.${uid}`,hook_id:`eq.${hookId}`}); return (await getHookDtos(db,[h],user))[0]; }
    if(action==='guardar'&&method==='POST'){
      const fav=first(await db.select('hook_favorites',{select:'hook_id',user_id:`eq.${uid}`,hook_id:`eq.${hookId}`,limit:1}));
      if(fav) await db.delete('hook_favorites',{user_id:`eq.${uid}`,hook_id:`eq.${hookId}`}); else await db.insert('hook_favorites',{user_id:uid,hook_id:hookId});
      return (await getHookDtos(db,[h],user))[0];
    }
    if(action==='vista'&&method==='POST'){
      if(h.visibility==='public'&&h.author_id!==uid){ const views=await db.rpc('increment_public_hook_view',{p_hook_id:hookId}); return {vistas:views}; }
      return {vistas:h.views};
    }
    if(action==='reporte'&&method==='POST'){
      const reason=inList(body.motivo,MOTIVOS,'El motivo'); const comment=typeof body.comentario==='string'?body.comentario.trim().slice(0,200):'';
      const result=await db.rpc('report_public_hook',{p_hook_id:hookId,p_reason:reason,p_comment:comment}); return {ok:true,oculto:Boolean(result?.hidden)};
    }
  }
  if(method==='GET' && path==='/api/publicaciones'){
    const events=await getPublications(db,uid,query);
    await db.insert('user_activity',{user_id:uid,section:'calendario',filters:{red:query.get('red'),formato:query.get('formato'),etiqueta:query.get('etiqueta')}}).catch(()=>{});
    return events;
  }
  if(method==='POST' && path==='/api/publicaciones'){
    const values=await saveCalendarEvent(db,user,body);
    const p=first(await db.insert('calendar_events',{user_id:uid,...values}));
    await ensureUpcomingNotifications(db,uid,[p]);
    return (await getPublications(db,uid,new URLSearchParams())).find(x=>x.id===p.id);
  }
  const publicationMatch=path.match(/^\/api\/publicaciones\/([^/]+)(?:\/estadisticas)?$/);
  if(publicationMatch){
    const eventId=decodeURIComponent(publicationMatch[1]);
    const p=first(await db.select('calendar_events',{select:'*',id:`eq.${eventId}`,user_id:`eq.${uid}`,limit:1})); if(!p) fail(404,'No encontramos esa publicación.');
    if(method==='PUT'&&path.endsWith('/estadisticas')){
      const stats={event_id:eventId,reach:integer(body.alcance,'El alcance'),interactions:integer(body.interacciones,'Las interacciones'),followers_gained:integer(body.seguidores,'Los seguidores ganados')};
      await db.upsert('publication_stats',stats,'event_id'); await db.update('calendar_events',{id:`eq.${eventId}`,user_id:`eq.${uid}`},{status:'published'});
      return (await getPublications(db,uid,new URLSearchParams())).find(x=>x.id===eventId);
    }
    if(method==='PUT'){
      const values=await saveCalendarEvent(db,user,body,p);
      await db.update('calendar_events',{id:`eq.${eventId}`,user_id:`eq.${uid}`},values);
      return (await getPublications(db,uid,new URLSearchParams())).find(x=>x.id===eventId);
    }
    if(method==='DELETE'){ await db.delete('calendar_events',{id:`eq.${eventId}`,user_id:`eq.${uid}`}); return {ok:true}; }
  }
  if(method==='GET'&&path==='/api/ideas') return getIdeaBoard(db,uid);
  if(method==='POST'&&path==='/api/ideas'){
    const n=first(await db.insert('brainstorm_notes',{user_id:uid,body:text(body.texto,'idea',40),x:Math.round(8+Math.random()*72),y:Math.round(10+Math.random()*66),color:COLORES.includes(body.color)?body.color:COLORES[Math.floor(Math.random()*3)]}));
    return {id:n.id,usuarioId:uid,texto:n.body,x:Number(n.x),y:Number(n.y),color:n.color};
  }
  const noteMatch=path.match(/^\/api\/ideas\/([^/]+)$/);
  if(noteMatch){
    const noteId=decodeURIComponent(noteMatch[1]);
    if(method==='PUT'){
      const patch={}; if(body.x!==undefined) patch.x=Math.min(92,Math.max(0,Number(body.x)||0)); if(body.y!==undefined) patch.y=Math.min(90,Math.max(0,Number(body.y)||0)); if(body.texto!==undefined) patch.body=text(body.texto,'idea',40);
      const updated=first(await db.update('brainstorm_notes',{id:`eq.${noteId}`,user_id:`eq.${uid}`},patch)); if(!updated) fail(404,'No encontramos esa nota.');
      return {id:updated.id,usuarioId:uid,texto:updated.body,x:Number(updated.x),y:Number(updated.y),color:updated.color};
    }
    if(method==='DELETE'){ const deleted=await db.delete('brainstorm_notes',{id:`eq.${noteId}`,user_id:`eq.${uid}`}); if(!deleted.length) fail(404,'No encontramos esa nota.'); return {ok:true}; }
  }
  if(path==='/api/ideas/hilos'&&method==='POST'){
    const a=text(body.a,'nota A',80),b=text(body.b,'nota B',80); if(a===b) fail(400,'Elige dos notas distintas.');
    const [noteA,noteB]=[a,b].sort();
    const existing=first(await db.select('brainstorm_threads',{select:'*',user_id:`eq.${uid}`,note_a:`eq.${noteA}`,note_b:`eq.${noteB}`,limit:1}));
    if(existing){await db.delete('brainstorm_threads',{id:`eq.${existing.id}`,user_id:`eq.${uid}`});return {accion:'quitado',hilo:{id:existing.id,a:existing.note_a,b:existing.note_b}};}
    const created=first(await db.insert('brainstorm_threads',{user_id:uid,note_a:noteA,note_b:noteB})); return {accion:'creado',hilo:{id:created.id,a:created.note_a,b:created.note_b}};
  }
  const threadMatch=path.match(/^\/api\/ideas\/hilos\/([^/]+)$/);
  if(threadMatch&&method==='DELETE'){const deleted=await db.delete('brainstorm_threads',{id:`eq.${decodeURIComponent(threadMatch[1])}`,user_id:`eq.${uid}`});if(!deleted.length)fail(404,'No encontramos ese hilo.');return {ok:true};}
  if(method==='GET'&&path==='/api/tendencias') return extras.getTrends?.() || {semana:today(),categorias:NEWS_CATEGORIAS,conteo:{},tendencias:[],aviso:'No hay noticias disponibles.'};
  if(method==='POST'&&path==='/api/notificaciones/leer'){
    await db.update('notifications',{user_id:`eq.${uid}`,is_read:'eq.false'},{is_read:true}); return {ok:true};
  }
  return null;
}
