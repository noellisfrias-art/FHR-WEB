import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const supabase=createClient("https://ekkphmfdttgaxntomyex.supabase.co","sb_publishable_OR1l7O-3sOVTAcz6AQ902A_MqSHvQ-d");
const tabs=[...document.querySelectorAll("[data-selectivo-tab]")],views=[...document.querySelectorAll("[data-selectivo-view]")];
const $=id=>document.getElementById(id);let snapshot=null,session=null,adminPlayerPage=1;
function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function feedback(message,error=false){const node=$("selectivo-admin-feedback");if(node){node.textContent=message;node.classList.toggle("is-error",error);}}
async function refresh(){
 const auth=await supabase.auth.getSession();session=auth.data.session;
 const response=await fetch("/api/selectivo",{headers:session?{Authorization:"Bearer "+session.access_token}:{},cache:"no-store"});
 const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||"No fue posible cargar el Selectivo.");snapshot=data;
 render(data);
}
function render(data){
 const aspirants=data.seasonPhase==="regular_season",competitionName=aspirants?"Liga de Aspirantes":"Copa Combines",moduleName=aspirants?"Liga de Aspirantes":"Selectivo FHR",matchCount=Number(data.matchCount||3);
 const navLabel=document.querySelector('a[href="#selectivo"]');if(navLabel){navLabel.lastChild.textContent=aspirants?"Liga de Aspirantes":"Selectivo FHR";navLabel.setAttribute("aria-label",aspirants?"Liga de Aspirantes":"Selectivo FHR");}const nav=document.querySelector(".selectivo-tabs");if(nav)nav.setAttribute("aria-label","Secciones de "+moduleName);
 const heading=$("selectivo-title");if(heading)heading.innerHTML=aspirants?'LIGA DE <em>ASPIRANTES.</em>':'SELECTIVO <em>FHR.</em>';
 const competitionTab=tabs.find(t=>t.dataset.selectivoTab==="cup");if(competitionTab)competitionTab.textContent=competitionName;
 const sectionLabel=document.querySelector(".selectivo-status small");if(sectionLabel)sectionLabel.textContent="ESTADO DE "+moduleName.toLocaleUpperCase("es");
 const rulesLabel=document.querySelector(".selectivo-rules-heading>span");if(rulesLabel)rulesLabel.textContent="FHR / "+moduleName.toLocaleUpperCase("es");
 const formatStat=document.querySelector(".selectivo-stats article:first-child b");if(formatStat)formatStat.textContent=matchCount+" PARTIDOS";
 const cupStat=document.querySelector(".selectivo-stats article:last-child small");if(cupStat)cupStat.textContent=competitionName.toLocaleUpperCase("es");
 const seriesRule=document.querySelector(".selectivo-rules-grid article:nth-child(2) p");if(seriesRule)seriesRule.textContent="Cada serie se disputa entre seis jugadores en dos equipos de tres y consta de "+matchCount+" partidos. Se prioriza el mismo Tier; solo se mezclan Tiers consecutivos cuando los MMR están dentro del margen de 18 puntos desde el límite entre ambos.";
 const pointsRule=document.querySelector(".selectivo-rules-grid article:nth-child(6)");if(pointsRule){const b=pointsRule.querySelector("b"),p=pointsRule.querySelector("p");if(b)b.textContent="06 · "+competitionName.toLocaleUpperCase("es");if(p)p.textContent="Cada victoria individual suma 1 punto. Ganar todos los "+matchCount+" partidos de una serie otorga 2 puntos extra. Las derrotas no restan puntos. La clasificación pertenece a esta etapa y se reinicia al cambiar de pretemporada a temporada regular.";}
 const seriesHeading=views.find(v=>v.dataset.selectivoView==="series")?.querySelector(".selectivo-title-row p");if(seriesHeading)seriesHeading.textContent="Consulta tus equipos, los "+matchCount+" partidos de cada serie, marcadores y confirmaciones.";
 const mmrRule=views.find(v=>v.dataset.selectivoView==="mmr")?.querySelector(".selectivo-rule p:last-child");if(mmrRule)mmrRule.textContent="El MMR efectivo es exclusivo de "+moduleName+". Los cambios de Tier se aplican automáticamente según los rangos de la temporada y no modifican el MMR ni el Tier oficial de FHR.";
 const admin=Boolean(data.viewer?.isAdmin);$("selectivo-admin-tab").hidden=!admin;
 const status=document.querySelector(".selectivo-status strong"),note=document.querySelector(".selectivo-status p");
 if(status)status.textContent=data.openConvocation?"Registro abierto":"Sin convocatoria abierta";
 if(note)note.textContent=data.openConvocation?"Convocatoria #"+data.openConvocation.id+" · Puedes confirmar tu participación.":"Administración aún no ha habilitado el registro.";
 const homeRegister=$("selectivo-register-home"),homeStatus=$("selectivo-register-status"),homeNote=$("selectivo-register-note");
 if(homeStatus)homeStatus.textContent=data.openConvocation?"Convocatoria #"+data.openConvocation.id+" · Registro abierto":"Registro cerrado";
 const pendingSeries=Boolean(data.hasPendingSeries),disabledPlayer=Boolean(data.profile?.disabled_at);
 if(homeNote)homeNote.textContent=disabledPlayer?"Tu participación está inhabilitada. Contacta a Administración.":pendingSeries?"Tienes una serie pendiente. Completa todos sus partidos antes de registrarte nuevamente.":data.registration?"Ya estás inscrito en esta convocatoria.":data.openConvocation?"Regístrate con tu cuenta FHR para participar.":"El botón se habilitará cuando Administración abra una convocatoria.";
 if(homeRegister){homeRegister.disabled=!data.openConvocation||Boolean(data.registration)||pendingSeries||disabledPlayer;homeRegister.textContent=disabledPlayer?"Participación inhabilitada":pendingSeries?"Serie pendiente":data.registration?"Ya estás registrado":data.openConvocation?"Registrarme":"Registro cerrado";}
 const callView=views.find(v=>v.dataset.selectivoView==="calls");
 if(callView){const box=callView.querySelector(".selectivo-empty");const title=callView.querySelector(".selectivo-title-row span");
  title.textContent=data.openConvocation?"REGISTRO ABIERTO":"SIN CONVOCATORIAS";
  box.innerHTML=data.openConvocation?'<b>Convocatoria #'+esc(data.openConvocation.id)+' abierta.</b><p>El botón de registro está disponible en la pantalla inicial del Selectivo.</p>':'<b>Aún no hay convocatorias abiertas.</b><p>Cuando Administración habilite una, el estado y el botón de registro se actualizarán en la pantalla inicial.</p>';
 }
 const seriesView=views.find(v=>v.dataset.selectivoView==="series"),seriesBox=seriesView?.querySelector(".selectivo-empty");
 if(seriesBox){const groups=new Map();for(const row of data.series||[]){const s=row.selectivo_series;if(!s)continue;if(!groups.has(s.id))groups.set(s.id,{series:s,players:[]});groups.get(s.id).players.push(row);}
  seriesBox.innerHTML=groups.size?[...groups.values()].map(g=>'<article class="selectivo-series-card"><b>Serie #'+esc(g.series.id)+' · '+esc(g.series.status)+'</b><p>Equipo '+esc(g.players[0]?.team_side||"—")+' · '+g.players.length+' jugadores</p><small>'+(g.players.some(p=>p.creates_lobby)?"Tú creas el lobby. ": "")+(g.players.some(p=>p.uploads_replays)?"Tú subes las replays.":"")+'</small><div class="selectivo-match-list" id="selectivo-matches-'+esc(g.series.id)+'">Cargando partidos…</div></article>').join(""):'<b>Tus series aparecerán aquí.</b><p>Una serie se completa cuando sus partidos tienen resultados coincidentes y confirmados.</p>';
  for(const g of groups.values())loadMatches(g.series.id,g.players);
 }
 const mmrView=views.find(v=>v.dataset.selectivoView==="mmr");if(mmrView){const title=mmrView.querySelector(".selectivo-title-row span");title.textContent=data.profile?"MMR ACTIVO":"PADRÓN PENDIENTE";const box=mmrView.querySelector(".selectivo-rule");if(data.profile)box.innerHTML='<b>Tu MMR de la competencia</b><p>MMR inicial: '+esc(data.profile.initial_mmr)+' · MMR efectivo: '+esc(data.profile.effective_mmr)+' · Tier vigente: '+esc(data.tiers.find(t=>Number(t.id)===Number(data.profile.current_tier_id))?.name||"Pendiente")+'</p><p>Victorias: '+esc(data.profile.stats?.wins||0)+' · Derrotas: '+esc(data.profile.stats?.losses||0)+' · Variación neta: '+esc(data.profile.stats?.net||0)+'</p><p>Este valor no modifica tu MMR oficial FHR.</p>';}
 const cupView=views.find(v=>v.dataset.selectivoView==="cup"),cupBox=cupView?.querySelector(".selectivo-empty");if(cupBox){const title=cupView?.querySelector(".selectivo-title-row h3"),desc=cupView?.querySelector(".selectivo-title-row p");if(title)title.textContent=competitionName;if(desc)desc.textContent=aspirants?"Clasificación general: los primeros seis lugares avanzan a la final.":"Tabla acumulada con los diez mejores jugadores de cada Tier.";cupBox.innerHTML=aspirants?(data.aspirantsLeaderboard||[]).map(p=>'<div class="selectivo-aspirant-row '+(p.finalist?"selectivo-finalist":"")+'"><span class="selectivo-aspirant-rank">'+p.rank+'</span><span class="selectivo-aspirant-name">'+esc(p.gamertag)+' <small>'+esc(data.tiers.find(t=>Number(t.id)===Number(p.tier_id))?.name||"Tier pendiente")+'</small></span><b>'+esc(p.points)+' pts</b>'+(p.finalist?'<strong>FINALISTA</strong>':'')+'</div>').join("")||'<b>La clasificación aparecerá cuando existan series completadas.</b>':(data.leaderboard||[]).map(t=>'<section class="selectivo-cup-tier"><h4>'+esc(t.tier_name)+'</h4><ol>'+t.players.map(p=>'<li><span>'+esc(p.gamertag)+'</span><b>'+esc(p.points)+' pts</b></li>').join("")+'</ol></section>').join("")||'<b>La clasificación aparecerá cuando existan series completadas.</b>';}
 if(admin&&data.admin)renderAdmin(data);
}
async function loadMatches(seriesId,players){
 const response=await fetch("/api/selectivo?series_id="+seriesId,{headers:session?{Authorization:"Bearer "+session.access_token}:{}});
 if(!response.ok)return;const data=await response.json();const node=$("selectivo-matches-"+seriesId);if(!node)return;
 node.innerHTML='<div class="selectivo-series-members"><small>Serie #'+esc(seriesId)+' · '+(data.series?.created_at?new Date(data.series.created_at).toLocaleString("es-MX"):"")+'</small>'+(data.players||[]).map(p=>'<span><b>'+esc(p.people?.gamertag)+'</b> · '+esc(p.team_side==='home'?'LOCAL':'VISITANTE')+' · MMR inicial '+esc(p.selectivo_profile?.initial_mmr??'—')+' · MMR final '+esc(p.selectivo_profile?.effective_mmr??'—')+' · Δ '+esc(Number(p.selectivo_profile?.effective_mmr??0)-Number(p.selectivo_profile?.initial_mmr??0))+(p.creates_lobby?' · CREA LOBBY':'')+(p.uploads_replays?' · SUBE REPLAYS':'')+(p.replay_url?' · <a href="'+esc(p.replay_url)+'" target="_blank" rel="noopener">Ver replay</a>':'')+'</span>').join("")+'</div>'+(data.series?.lobby_details?'<p class="selectivo-lobby-details">Lobby: '+esc(data.series.lobby_details)+'</p>':'')+(data.players||[]).some(p=>p.creates_lobby&&Number(p.person_id)===Number(snapshot.viewer?.personId))?'<form class="selectivo-lobby-form"><input name="details" placeholder="Nombre o código del lobby" value="'+esc(data.series?.lobby_details||'')+'"><button>Guardar lobby</button></form>':''+(data.players||[]).some(p=>p.uploads_replays&&Number(p.person_id)===Number(snapshot.viewer?.personId))?'<form class="selectivo-replay-form"><input name="url" type="url" placeholder="Enlace HTTPS de replay" value="'+esc(data.players.find(p=>p.uploads_replays&&Number(p.person_id)===Number(snapshot.viewer?.personId))?.replay_url||'')+'"><button>Guardar replay</button></form>':''+(data.matches||[]).map(m=>{
  const reports=m.selectivo_match_reports||[];
  const reportStatus=reports.map(r=>(r.team_side==="home"?"Local":"Visitante")+" reportado").join(" · ");
  return '<div class="selectivo-match-row"><div><span>Partido '+m.match_number+' / '+(snapshot?.matchCount||3)+' · '+esc(m.status)+'</span><small>'+esc(reportStatus||"Sin marcadores enviados")+'</small></div>'+(m.status==="confirmed"?"<b>"+m.home_score+" - "+m.away_score+"</b>":'<form data-match="'+m.id+'" class="selectivo-score-form"><input name="home" type="number" min="0" required placeholder="Local"><input name="away" type="number" min="0" required placeholder="Visitante"><button type="submit">Enviar marcador</button></form>')+'</div>';
 }).join("");
 node.querySelectorAll("form[data-match]").forEach(form=>form.addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(form);await action({action:"submit_result",matchId:Number(form.dataset.match),homeScore:Number(f.get("home")),awayScore:Number(f.get("away"))});await refresh();}));
 node.querySelector(".selectivo-lobby-form")?.addEventListener("submit",async e=>{e.preventDefault();await action({action:"save_lobby",seriesId,details:new FormData(e.currentTarget).get("details")});});
 node.querySelector(".selectivo-replay-form")?.addEventListener("submit",async e=>{e.preventDefault();await action({action:"save_replay",seriesId,url:new FormData(e.currentTarget).get("url")});});
 const reportButton=document.createElement("button");reportButton.type="button";reportButton.className="selectivo-action secondary";reportButton.textContent="Reportar incidencia";
 reportButton.addEventListener("click",async()=>{const reason=prompt("Describe el abandono o la incidencia para Administración:");if(reason?.trim())await action({action:"report_incident",seriesId,reason:reason.trim()});});
 node.append(reportButton);
}
function renderAdmin(data){
 const open=data.openConvocation;
 $("selectivo-admin-current").textContent=open?"Convocatoria #"+open.id+" abierta":"Sin convocatoria abierta";
 $("selectivo-admin-count").textContent=String((data.admin.registrations||[]).filter(r=>r.status==="registered"&&Number(r.convocation_id)===Number(open?.id)).length);
 $("selectivo-open-call").disabled=Boolean(open);
 $("selectivo-admin-convocations").innerHTML=(data.convocations||[]).map(c=>'<div class="selectivo-admin-row"><span>Convocatoria #'+c.id+' · '+esc(c.status)+'</span><div>'+(c.status==="open"?'<button data-close="'+c.id+'">Cerrar registro</button>':c.status==="closed"?'<button data-reopen="'+c.id+'">Reabrir registro</button><button data-generate="'+c.id+'">Generar series</button>':'')+'</div></div>').join("")||"Sin convocatorias.";
 const wrap=$("selectivo-admin-incidents");
 wrap.innerHTML=(data.admin.incidents||[]).filter(i=>i.status==="pending").map(i=>'<div class="selectivo-admin-row"><span>#'+i.id+' · '+esc(i.people?.gamertag)+' · '+esc(i.reason)+'</span><div><button data-incident="'+i.id+'" data-status="cleared">Cerrar sin sanción</button><button data-incident="'+i.id+'" data-status="upheld">Confirmar incidencia</button></div></div>').join("")||"No hay incidencias pendientes.";
 const active=data.admin.activeSeries||[];
 wrap.insertAdjacentHTML("beforeend",'<h4>Series pendientes</h4>'+active.map(s=>'<div class="selectivo-admin-row"><span>Serie #'+s.id+' · '+(s.selectivo_series_players||[]).map(p=>esc(p.people?.gamertag)).join(", ")+'</span><div><select data-responsible="'+s.id+'"><option value="" selected disabled>Selecciona responsable</option>'+(s.selectivo_series_players||[]).map(p=>'<option value="'+p.person_id+'">'+esc(p.people?.gamertag)+'</option>').join("")+'</select><button data-cancel-series="'+s.id+'">Cancelar serie</button></div></div>').join(""));
 const playerWrap=$("selectivo-admin-players"),search=$("selectivo-player-search"),tierFilter=$("selectivo-player-tier"),pagination=$("selectivo-admin-player-pagination");
 const profiles=data.admin.profiles||[];
 tierFilter.innerHTML='<option value="">Todos los Tiers</option>'+(data.tiers||[]).map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join("");
 const drawPlayers=()=>{
  const term=(search.value||"").trim().toLocaleLowerCase("es");
  const tier=tierFilter.value;
  const filtered=profiles.filter(p=>(!term||String(p.people?.gamertag||"").toLocaleLowerCase("es").includes(term)||String(p.people?.player_code||"").toLocaleLowerCase("es").includes(term))&&(!tier||String(p.current_tier_id)===tier));
  const pages=Math.max(1,Math.ceil(filtered.length/10));adminPlayerPage=Math.min(adminPlayerPage,pages);
  const visible=filtered.slice((adminPlayerPage-1)*10,adminPlayerPage*10);
  playerWrap.innerHTML=visible.map(p=>'<div class="selectivo-admin-row"><span>'+esc(p.people?.gamertag)+' · '+esc(p.people?.player_code||"")+' · MMR '+esc(p.effective_mmr)+' (inicial '+esc(p.initial_mmr)+')</span><div><select data-tier-person="'+p.person_id+'">'+(data.tiers||[]).map(t=>{const eligible=Number(p.effective_mmr)>=Number(t.mmr_min)&&Number(p.effective_mmr)<=Number(t.mmr_max);return '<option value="'+t.id+'" '+(Number(t.id)===Number(p.current_tier_id)?'selected':'')+' '+(!eligible?'disabled':'')+'>'+esc(t.name)+' · '+t.mmr_min+'–'+t.mmr_max+'</option>';}).join("")+'</select><button data-save-tier="'+p.person_id+'">Guardar Tier</button></div></div>').join("")||"No hay jugadores que coincidan con el filtro.";
  pagination.innerHTML='<button type="button" data-player-prev '+(adminPlayerPage<=1?'disabled':'')+'>Anterior</button><span>Página '+adminPlayerPage+' de '+pages+' · '+filtered.length+' jugadores</span><button type="button" data-player-next '+(adminPlayerPage>=pages?'disabled':'')+'>Siguiente</button>';
  pagination.querySelector("[data-player-prev]").onclick=()=>{adminPlayerPage=Math.max(1,adminPlayerPage-1);drawPlayers();};
  pagination.querySelector("[data-player-next]").onclick=()=>{adminPlayerPage=Math.min(pages,adminPlayerPage+1);drawPlayers();};
  playerWrap.querySelectorAll("[data-save-tier]").forEach(b=>b.onclick=()=>{const id=b.dataset.saveTier,select=playerWrap.querySelector('[data-tier-person="'+id+'"]');action({action:"update_player_tier",personId:Number(id),tierId:Number(select.value)});});
 };
 search.oninput=()=>{adminPlayerPage=1;drawPlayers();};tierFilter.onchange=()=>{adminPlayerPage=1;drawPlayers();};drawPlayers();
 const disputed=data.admin.disputedMatches||[];
 wrap.insertAdjacentHTML("beforeend",'<h4>Marcadores en disputa</h4>'+disputed.map(m=>'<form class="selectivo-resolve-form" data-resolve-match="'+m.id+'"><span>Partido '+m.match_number+' · Serie #'+m.series_id+' · '+(m.selectivo_series?.selectivo_series_players||[]).map(p=>esc(p.people?.gamertag)).join(", ")+'</span><input name="home" type="number" min="0" required placeholder="Local"><input name="away" type="number" min="0" required placeholder="Visitante"><button>Resolver marcador</button></form>').join("")||"No hay marcadores en disputa.");
 wrap.querySelectorAll("[data-resolve-match]").forEach(form=>form.addEventListener("submit",async e=>{e.preventDefault();const values=new FormData(form);if(confirm("¿Confirmas este resultado como resolución administrativa?"))await action({action:"resolve_disputed_match",matchId:Number(form.dataset.resolveMatch),homeScore:Number(values.get("home")),awayScore:Number(values.get("away"))});}));
 const disabled=data.admin.disabledPlayers||[];
 wrap.insertAdjacentHTML("beforeend",'<h4>Jugadores inhabilitados</h4>'+disabled.map(p=>'<div class="selectivo-admin-row"><span>'+esc(p.people?.gamertag)+' · '+esc(p.disabled_reason)+'</span><button data-reenable="'+p.person_id+'">Rehabilitar</button></div>').join(""));
 document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>action({action:"close_convocation",convocationId:Number(b.dataset.close)}));
 document.querySelectorAll("[data-reopen]").forEach(b=>b.onclick=()=>{if(confirm("¿Reabrir el registro de esta convocatoria para completar los grupos?"))action({action:"reopen_convocation",convocationId:Number(b.dataset.reopen)});});
 document.querySelectorAll("[data-generate]").forEach(b=>b.onclick=()=>{if(confirm("¿Generar series para todos los grupos completos de seis participantes?"))action({action:"generate_series",convocationId:Number(b.dataset.generate)});});
 document.querySelectorAll("[data-incident]").forEach(b=>b.onclick=()=>action({action:"review_incident",incidentId:Number(b.dataset.incident),status:b.dataset.status,notes:"Revisado por Administración."}));
 document.querySelectorAll("[data-cancel-series]").forEach(b=>b.onclick=()=>{const id=b.dataset.cancelSeries,select=wrap.querySelector('[data-responsible="'+id+'"]');if(!select?.value){alert("Selecciona primero al jugador responsable.");return;}const reason=prompt("Motivo de cancelación (abandono o inasistencia):");if(reason?.trim())action({action:"cancel_series",seriesId:Number(id),personId:Number(select.value),reason:reason.trim()});});
 document.querySelectorAll("[data-reenable]").forEach(b=>b.onclick=()=>{if(confirm("¿Rehabilitar manualmente a este jugador?"))action({action:"reenable_player",personId:Number(b.dataset.reenable)});});
}
async function action(payload,feedbackId="selectivo-admin-feedback"){
 try{const current=await supabase.auth.getSession();const token=current.data.session?.access_token;if(!token)throw new Error("Inicia sesión con Discord para continuar.");
  const response=await fetch("/api/selectivo",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||"No fue posible completar la acción.");
  if(feedbackId==="selectivo-admin-feedback")feedback(data.message||"Operación completada.");
  else {const el=$(feedbackId);if(el)el.textContent=data.message||"Registro completado.";}
  await refresh();return data;
 }catch(e){if(feedbackId==="selectivo-admin-feedback")feedback(e.message,true);else if($(feedbackId))$(feedbackId).textContent=e.message;return null;}
}
tabs.forEach(tab=>tab.addEventListener("click",()=>{const key=tab.dataset.selectivoTab;tabs.forEach(t=>t.classList.toggle("active",t===tab));views.forEach(v=>{const active=v.dataset.selectivoView===key;v.hidden=!active;v.classList.toggle("active",active);});}));
$("selectivo-register-home")?.addEventListener("click",async()=>{await action({action:"register"},"selectivo-register-home-feedback");});
$("selectivo-open-call")?.addEventListener("click",()=>action({action:"open_convocation"}));
$("selectivo-refresh")?.addEventListener("click",()=>refresh().then(()=>feedback("Información actualizada.")).catch(e=>feedback(e.message,true)));
supabase.auth.onAuthStateChange(()=>refresh().catch(()=>{}));
refresh().catch(e=>{const n=$("selectivo-admin-feedback");if(n)n.textContent=e.message;});


/* Laboratorio de pruebas local: nunca llama a Supabase ni a /api/selectivo. */
function initSelectivoLab(){
 const $l=id=>document.getElementById("lab-"+id);
 if(!$l("seed")||$l("seed").dataset.ready)return;
 $l("seed").dataset.ready="1";
 const first=["Astra","Blitz","Cobalto","Drako","Eclipse","Fénix","Glitch","Halcón","Ícaro","Jade","Karma","Lince","Mako","Nébula","Ónix","Pixel","Quasar","Ragnar","Sombra","Tritón","Umbra","Vórtice","Warden","Xenon"];
 const second=["Azul","Nova","Rush","Zero","Prime","Frost","Solar","Pulse","Nexus","Storm","Echo","Titan","Rift","Comet","Phantom","Vector","Orbit","Spark","Wolf","Viper","Zen"];
 const key="fhr-selectivo-lab-v1";\n const labMatchCount=()=>snapshot?.seasonPhase==="regular_season"?4:3;
 let state={players:[],open:false,registered:false,series:[],log:[]};
 const note=msg=>{state.log.unshift(new Date().toLocaleTimeString("es-MX")+" · "+msg);state.log=state.log.slice(0,18);};
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(state));}catch(e){}render();};
 const safe=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 function render(){
  $l("call-state").textContent=state.open?"REGISTRO ABIERTO":"REGISTRO CERRADO";
  $l("open").disabled=state.open||state.series.length>0;$l("close").disabled=!state.open;
  $l("registered-count").textContent=state.players.filter(p=>p.registered).length+" / "+state.players.length;
  $l("register-all").disabled=!state.open||!state.players.length||state.registered;
  $l("generate").disabled=state.open||state.players.filter(p=>p.registered).length<6||state.series.length>0;
  $l("series-count").textContent=state.series.length+" series";
  $l("players").innerHTML=state.players.length?state.players.map(p=>'<div class="lab-player"><span><b>'+safe(p.name)+'</b> <small>· Tier '+p.tier+'</small></span><span>'+p.mmr+' MMR '+(p.registered?'· Registrado':'')+'</span></div>').join(""):"Genera jugadores para comenzar.";
  $l("series").innerHTML=state.series.length?state.series.map(s=>'<article class="lab-series"><h5>Serie #'+s.id+'</h5><small>Local: '+s.home.map(id=>safe(state.players.find(p=>p.id===id)?.name)).join(", ")+'<br>Visitante: '+s.away.map(id=>safe(state.players.find(p=>p.id===id)?.name)).join(", ")+'</small>'+s.matches.map(m=>'<div class="lab-match"><div><b>Partido '+m.number+' / '+labMatchCount()+'</b><br><small>'+(m.status==="confirmed"?"Confirmado: "+m.home+" - "+m.away:m.status==="reported"?"Local reportó "+m.home+" - "+m.away+" · pendiente de confirmación":"Pendiente de marcador")+'</small></div><div>'+(m.status==="pending"?'<input type="number" min="0" max="99" id="lab-h-'+s.id+'-'+m.number+'" placeholder="L"><input type="number" min="0" max="99" id="lab-a-'+s.id+'-'+m.number+'" placeholder="V"><button type="button" data-lab-report="'+s.id+'" data-match="'+m.number+'">Registrar local</button>':m.status==="reported"?'<button type="button" data-lab-confirm="'+s.id+'" data-match="'+m.number+'">Confirmar visitante</button>':'<b>OK</b>')+'</div></div>').join("")+'</article>').join(""):"Primero genera jugadores y series.";
  const sorted=[...state.players].sort((a,b)=>b.points-a.points||b.mmr-a.mmr);
  $l("leaderboard").innerHTML=sorted.length?'<table class="lab-table"><thead><tr><th>Jugador</th><th>Tier</th><th>MMR prueba</th><th>Victorias</th><th>Puntos</th></tr></thead><tbody>'+sorted.map(p=>'<tr><td>'+safe(p.name)+'</td><td>'+p.tier+'</td><td>'+p.mmr+'</td><td>'+p.wins+'</td><td>'+p.points+'</td></tr>').join("")+'</tbody></table>':"Aún no hay resultados confirmados.";
  $l("log").textContent=state.log.join("\\n")||"Laboratorio listo. Datos locales de prueba.";
 }
 function makePlayers(){const pool=[];while(pool.length<12){const name=first[Math.floor(Math.random()*first.length)]+" "+second[Math.floor(Math.random()*second.length)];if(!pool.some(p=>p.name===name))pool.push({id:pool.length+1,name,tier:["A","B","C","D"][Math.floor(pool.length/3)],mmr:1000+Math.floor(Math.random()*121)-60,points:0,wins:0,losses:0,registered:false});}state={players:pool,open:false,registered:false,series:[],log:[]};note("Se generaron 12 jugadores ficticios.");save();}
 function report(sid,n){const s=state.series.find(x=>x.id===sid),m=s?.matches.find(x=>x.number===n),h=Number($l("h-"+sid+"-"+n)?.value),a=Number($l("a-"+sid+"-"+n)?.value);if(!m||!Number.isInteger(h)||!Number.isInteger(a)||h<0||a<0||h===a){alert("Introduce dos marcadores válidos y sin empate.");return;}m.home=h;m.away=a;m.status="reported";note("Serie "+sid+", partido "+n+": marcador local "+h+"-"+a+".");save();}
 function confirmScore(sid,n){const s=state.series.find(x=>x.id===sid),m=s?.matches.find(x=>x.number===n);if(!m||m.status!=="reported")return;if(!confirm("¿Confirmar como visitante el marcador "+m.home+" - "+m.away+"?"))return;m.status="confirmed";const homeWon=m.home>m.away;for(const id of s.home){const p=state.players.find(x=>x.id===id);p.mmr+=homeWon?9:-9;if(homeWon){p.wins++;p.points++;}else p.losses++;}for(const id of s.away){const p=state.players.find(x=>x.id===id);p.mmr+=homeWon?-9:9;if(homeWon)p.losses++;else{p.wins++;p.points++;}}if(s.matches.every(x=>x.status==="confirmed")){const hw=s.matches.filter(x=>x.home>x.away).length,aw=labMatchCount()-hw;if(hw===labMatchCount())for(const id of s.home)state.players.find(x=>x.id===id).points+=2;if(aw===labMatchCount())for(const id of s.away)state.players.find(x=>x.id===id).points+=2;note("Serie "+sid+" completada. "+(hw===3||aw===3?"Bonus por barrida aplicado.":"Sin barrida."));}else note("Marcador confirmado; MMR y puntos actualizados.");save();}
 $l("seed").onclick=makePlayers;
 $l("reset").onclick=()=>{if(confirm("¿Borrar la simulación local y comenzar de nuevo?")){state={players:[],open:false,registered:false,series:[],log:[]};note("Simulación reiniciada.");save();}};
 $l("open").onclick=()=>{state.open=true;note("Administración abrió la convocatoria de prueba.");save();};
 $l("close").onclick=()=>{state.open=false;note("Administración cerró el registro.");save();};
 $l("register-all").onclick=()=>{if(!state.open)return;state.players.forEach(p=>p.registered=true);state.registered=true;note("Se registraron "+state.players.length+" jugadores ficticios.");save();};
 $l("generate").onclick=()=>{const list=state.players.filter(p=>p.registered);if(list.length%6!==0){alert("Solo se emparejan grupos completos de seis.");return;}for(let i=0;i<list.length;i+=6){const group=list.slice(i,i+6);state.series.push({id:state.series.length+1,home:group.slice(0,3).map(p=>p.id),away:group.slice(3,6).map(p=>p.id),matches:Array.from({length:labMatchCount()},(_,i)=>({number:i+1,status:"pending",home:null,away:null}))});}note("Se generaron "+state.series.length+" series de tres partidos.");save();};
 $l("series").addEventListener("click",e=>{const r=e.target.closest("[data-lab-report]"),c=e.target.closest("[data-lab-confirm]");if(r)report(Number(r.dataset.labReport),Number(r.dataset.match));if(c)confirmScore(Number(c.dataset.labConfirm),Number(c.dataset.match));});
 try{const stored=JSON.parse(localStorage.getItem(key)||"null");if(stored)state=stored;}catch(e){}
 render();
}
initSelectivoLab();
