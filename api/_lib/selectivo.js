import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { getAuthenticatedUser } from "./auth.js";

const adminRoles=["super_admin","operations_admin"];
const validId=value=>/^\d{1,18}$/.test(String(value??""))&&Number.isSafeInteger(Number(value))&&Number(value)>0;
const fail=(res,status,error)=>res.status(status).json({ok:false,error});
async function actor(request,supabase){
 const auth=await getAuthenticatedUser(request);if(auth.error)return {error:auth.error};
 const [{data:person,error:personError},{data:admin,error:adminError}]=await Promise.all([
  supabase.from("people").select("id,gamertag").eq("auth_user_id",auth.user.id).eq("is_active",true).eq("registration_status","approved").maybeSingle(),
  supabase.from("admin_users").select("role").eq("auth_user_id",auth.user.id).eq("is_active",true).maybeSingle()
 ]);
 if(personError)throw personError;if(adminError)throw adminError;
 return {user:auth.user,person,role:admin?.role||null,isAdmin:adminRoles.includes(admin?.role)};
}
async function currentTierReview(supabase,personId){
 const {data:season,error:seasonError}=await supabase.from("seasons").select("id").eq("is_current",true).maybeSingle();
 if(seasonError)throw seasonError;if(!season)return null;
 const {data,error}=await supabase.from("player_season_tier_reviews").select("tier_id,mmr,reviewed_at,id")
  .eq("season_id",season.id).eq("tracker_status","verified").eq("person_id",personId)
  .order("reviewed_at",{ascending:false,nullsFirst:false}).order("id",{ascending:false}).limit(1).maybeSingle();
 if(error)throw error;return data;
}
async function loadPublic(supabase,personId){
 const [{data:open,error:openError},{data:convocations,error:convError}]=await Promise.all([
  supabase.from("selectivo_convocations").select("id,status,opened_at,closed_at").eq("status","open").order("id",{ascending:false}).limit(1).maybeSingle(),
  supabase.from("selectivo_convocations").select("id,status,opened_at,closed_at,generated_at").order("id",{ascending:false}).limit(10)
 ]);
 if(openError)throw openError;if(convError)throw convError;
 let profile=null,registration=null,series=[];
 if(personId){
  const [{data:p,error:pe},{data:r,error:re},{data:sp,error:spe}]=await Promise.all([
   supabase.from("selectivo_player_profiles").select("person_id,initial_mmr,effective_mmr,initial_tier_id,current_tier_id,disabled_at,disabled_reason").eq("person_id",personId).maybeSingle(),
   supabase.from("selectivo_registrations").select("id,status,registered_at,convocation_id").eq("person_id",personId).eq("status","registered").order("registered_at",{ascending:false}).limit(1).maybeSingle(),
   supabase.from("selectivo_series_players").select("series_id,team_side,team_order,creates_lobby,uploads_replays,selectivo_series!inner(id,convocation_id,status,created_at,completed_at,cancellation_reason)").eq("person_id",personId).order("id",{ascending:false}).limit(60)
  ]);
  if(pe)throw pe;if(re)throw re;if(spe)throw spe;
  profile=p;registration=r;series=sp||[];
  if(profile){const {data:ledger,error:ledgerError}=await supabase.from("selectivo_mmr_ledger").select("delta").eq("person_id",personId);if(ledgerError)throw ledgerError;profile.stats={wins:(ledger||[]).filter(x=>x.delta>0).length,losses:(ledger||[]).filter(x=>x.delta<0).length,net:(ledger||[]).reduce((sum,x)=>sum+Number(x.delta),0)};}
 }
 const {data:currentSeason,error:currentSeasonError}=await supabase.from("seasons").select("id").eq("is_current",true).maybeSingle();
 if(currentSeasonError)throw currentSeasonError;
 let tiers=[];
 if(currentSeason){
  const {data:settings,error:settingsError}=await supabase.from("season_tier_settings").select("tier_id,mmr_min,mmr_max").eq("season_id",currentSeason.id).eq("is_active",true);
  if(settingsError)throw settingsError;
  const tierIds=(settings||[]).map(row=>row.tier_id);
  if(tierIds.length){
   const {data:tierRows,error:tierError}=await supabase.from("tiers").select("id,name,sort_order").in("id",tierIds).eq("is_active",true).order("sort_order");
   if(tierError)throw tierError;
   tiers=(tierRows||[]).map(t=>({...t,...(settings||[]).find(row=>Number(row.tier_id)===Number(t.id))}));
  }
 }
 const {data:profiles,error:profilesError}=await supabase.from("selectivo_player_profiles").select("person_id,current_tier_id");
 if(profilesError)throw profilesError;
 const tierById=new Map((tiers||[]).map(t=>[Number(t.id),t.name]));
 const leaderboard=[];
 for(const tier of tiers||[]){
  const ids=(profiles||[]).filter(p=>Number(p.current_tier_id)===Number(tier.id)).map(p=>p.person_id);
  if(!ids.length){leaderboard.push({tier_id:tier.id,tier_name:tier.name,players:[]});continue;}
  const [{data:people,error:peopleError},{data:points,error:pointsError}]=await Promise.all([
   supabase.from("people").select("id,gamertag").in("id",ids),
   supabase.from("selectivo_cup_ledger").select("person_id,points").in("person_id",ids)
  ]);
  if(peopleError)throw peopleError;if(pointsError)throw pointsError;
  const totals=new Map();for(const row of points||[])totals.set(Number(row.person_id),(totals.get(Number(row.person_id))||0)+Number(row.points));
  leaderboard.push({tier_id:tier.id,tier_name:tier.name,players:(people||[]).map(p=>({person_id:p.id,gamertag:p.gamertag,points:totals.get(Number(p.id))||0})).sort((a,b)=>b.points-a.points||a.gamertag.localeCompare(b.gamertag,"es")).slice(0,10)});
 }
 return {openConvocation:open||null,convocations:convocations||[],tiers:tiers||[],profile,registration,series,leaderboard};
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return fail(res,405,"Método no permitido.");}
 const supabase=getSupabaseAdmin();
 try{
  let currentActor=null;
  if(req.headers.authorization){currentActor=await actor(req,supabase);if(currentActor.error)return fail(res,currentActor.error.status,currentActor.error.message);}
  if(req.method==="GET"){
   if(req.query?.series_id){
    if(!currentActor)return fail(res,401,"Inicia sesión para consultar una serie.");
    if(!validId(req.query.series_id))return fail(res,400,"Serie no válida.");
    const {data:series,error:seriesError}=await supabase.from("selectivo_series").select("id,convocation_id,status,created_at,completed_at,cancellation_reason,lobby_details").eq("id",req.query.series_id).maybeSingle();
    if(seriesError)throw seriesError;if(!series)return fail(res,404,"No se encontró la serie.");
    const [{data:players,error:playersError},{data:matches,error:matchesError}]=await Promise.all([
     supabase.from("selectivo_series_players").select("person_id,team_side,team_order,creates_lobby,uploads_replays,replay_url,people!inner(gamertag,player_code)").eq("series_id",series.id).order("team_side").order("team_order"),
     supabase.from("selectivo_matches").select("id,match_number,status,home_score,away_score,confirmed_at,selectivo_match_reports(team_side,home_score,away_score,submitted_at)").eq("series_id",series.id).order("match_number")
    ]);
    if(playersError)throw playersError;if(matchesError)throw matchesError;
    if(!currentActor.isAdmin&&(!currentActor.person||!((players||[]).some(p=>Number(p.person_id)===Number(currentActor.person.id)))))return fail(res,403,"Solo los participantes o Administración pueden consultar esta serie.");
    const playerIds=(players||[]).map(p=>p.person_id);
    const {data:profiles,error:profilesError}=playerIds.length?await supabase.from("selectivo_player_profiles").select("person_id,initial_mmr,effective_mmr").in("person_id",playerIds):{data:[],error:null};
    if(profilesError)throw profilesError;
    const profileMap=new Map((profiles||[]).map(p=>[Number(p.person_id),p]));
    const detailedPlayers=(players||[]).map(p=>({...p,selectivo_profile:profileMap.get(Number(p.person_id))||null}));
    return res.status(200).json({ok:true,series,players:detailedPlayers,matches:matches||[]});
   }
   const result=await loadPublic(supabase,currentActor?.person?.id||null);
   if(currentActor?.isAdmin){
    const [{data:registrations,error:re},{data:incidents,error:ie},{data:activeSeries,error:ase},{data:disabledPlayers,error:dpe},{data:selectivoProfiles,error:spe},{data:disputedMatches,error:dme}]=await Promise.all([
     supabase.from("selectivo_registrations").select("id,convocation_id,person_id,tier_id,effective_mmr_at_registration,status,registered_at,people!inner(gamertag,player_code)").order("registered_at",{ascending:false}).limit(300),
     supabase.from("selectivo_incidents").select("id,series_id,person_id,reason,status,admin_notes,created_at,people!inner(gamertag)").order("created_at",{ascending:false}).limit(100),
     supabase.from("selectivo_series").select("id,convocation_id,created_at,selectivo_series_players(person_id,people!inner(gamertag))").eq("status","in_progress").order("created_at",{ascending:false}).limit(100),
     supabase.from("selectivo_player_profiles").select("person_id,disabled_at,disabled_reason,people!inner(gamertag)").not("disabled_at","is",null),
     supabase.from("selectivo_player_profiles").select("person_id,disabled_at,disabled_reason,initial_mmr,effective_mmr,current_tier_id,people!inner(gamertag,player_code)").order("effective_mmr",{ascending:false}),
     supabase.from("selectivo_matches").select("id,series_id,match_number,home_score,away_score,selectivo_series!inner(convocation_id,selectivo_series_players(person_id,team_side,people!inner(gamertag)))").eq("status","disputed").order("id",{ascending:false}).limit(100)
    ]);
    if(re)throw re;if(ie)throw ie;if(ase)throw ase;if(dpe)throw dpe;if(spe)throw spe;if(dme)throw dme;result.admin={registrations:registrations||[],incidents:incidents||[],activeSeries:activeSeries||[],disabledPlayers:disabledPlayers||[],profiles:selectivoProfiles||[],disputedMatches:disputedMatches||[]};
   }
   return res.status(200).json({ok:true,...result,viewer:{personId:currentActor?.person?.id||null,isAdmin:Boolean(currentActor?.isAdmin)}});
  }
  if(!currentActor)return fail(res,401,"Inicia sesión con tu cuenta FHR.");
  const body=req.body||{},action=body.action;
  if(action==="register"){
   const person=currentActor.person;if(!person)return fail(res,403,"Solo jugadores aprobados del padrón FHR pueden registrarse.");
   const {data:open,error:oe}=await supabase.from("selectivo_convocations").select("id").eq("status","open").order("id",{ascending:false}).limit(1).maybeSingle();
   if(oe)throw oe;if(!open)return fail(res,409,"No hay una convocatoria abierta.");
   const {data:profile,error:pe}=await supabase.from("selectivo_player_profiles").select("disabled_at").eq("person_id",person.id).maybeSingle();
   if(pe)throw pe;if(profile?.disabled_at)return fail(res,403,"Tu participación está inhabilitada. Contacta a Administración.");
   const {data:pending,error:pendingError}=await supabase.from("selectivo_series_players").select("series_id,selectivo_series!inner(status)").eq("person_id",person.id).eq("selectivo_series.status","in_progress").limit(1);
   if(pendingError)throw pendingError;if(pending?.length)return fail(res,409,"Tienes una serie pendiente. Debes completar sus tres resultados antes de registrarte nuevamente.");
   const review=await currentTierReview(supabase,person.id);if(!review?.tier_id||review.mmr==null)return fail(res,409,"Tu MMR y Tier deben estar verificados en el padrón antes de participar.");
   const {data:existing,error:existingError}=await supabase.from("selectivo_registrations").select("id,convocation_id").eq("person_id",person.id).eq("status","registered").order("registered_at",{ascending:false}).limit(1).maybeSingle();
   if(existingError)throw existingError;if(existing)return fail(res,409,"Ya tienes un registro pendiente en otra convocatoria. Debes esperar a que se generen tus series.");
   const {data:profileSaved,error:profileError}=await supabase.from("selectivo_player_profiles").upsert({person_id:person.id,initial_mmr:review.mmr,effective_mmr:review.mmr,initial_tier_id:review.tier_id,current_tier_id:review.tier_id,updated_at:new Date().toISOString()},{onConflict:"person_id",ignoreDuplicates:true}).select("person_id").maybeSingle();
   if(profileError)throw profileError;
   const {data:profileNow,error:profileNowError}=await supabase.from("selectivo_player_profiles").select("effective_mmr,current_tier_id,disabled_at").eq("person_id",person.id).single();
   if(profileNowError)throw profileNowError;if(profileNow.disabled_at)return fail(res,403,"Tu participación está inhabilitada.");
   const {data:registration,error}=await supabase.from("selectivo_registrations").insert({convocation_id:open.id,person_id:person.id,tier_id:profileNow.current_tier_id,effective_mmr_at_registration:profileNow.effective_mmr}).select("id,status").single();
   if(error){if(error.code==="23505")return fail(res,409,"Ya estás registrado en esta convocatoria.");throw error;}
   return res.status(201).json({ok:true,registration});
  }
  if(action==="submit_result"){
   if(!currentActor.person)return fail(res,403,"Tu cuenta no está vinculada a un jugador aprobado.");
   if(!validId(body.matchId)||!Number.isInteger(body.homeScore)||!Number.isInteger(body.awayScore))return fail(res,400,"Marcador no válido.");
   const {data,error}=await supabase.rpc("fhr_selectivo_submit_result",{p_match_id:Number(body.matchId),p_person_id:currentActor.person.id,p_home_score:body.homeScore,p_away_score:body.awayScore});
   if(error)return fail(res,error.code==="P0001"?409:500,error.message||"No fue posible registrar el marcador.");
   return res.status(200).json({ok:true,result:data});
  }
  if(action==="save_lobby"){
   if(!currentActor.person||!validId(body.seriesId))return fail(res,400,"Serie no válida.");
   const {data:membership,error:membershipError}=await supabase.from("selectivo_series_players").select("id,creates_lobby").eq("series_id",body.seriesId).eq("person_id",currentActor.person.id).maybeSingle();
   if(membershipError)throw membershipError;if(!membership?.creates_lobby)return fail(res,403,"Solo el primer jugador del equipo local puede registrar los datos del lobby.");
   const details=String(body.details||"").trim().slice(0,500);if(!details)return fail(res,400,"Escribe el nombre o código del lobby.");
   const {error}=await supabase.from("selectivo_series").update({lobby_details:details}).eq("id",body.seriesId).eq("status","in_progress");if(error)throw error;
   return res.status(200).json({ok:true,message:"Datos del lobby guardados."});
  }
  if(action==="save_replay"){
   if(!currentActor.person||!validId(body.seriesId))return fail(res,400,"Serie no válida.");
   const {data:membership,error:membershipError}=await supabase.from("selectivo_series_players").select("id,uploads_replays").eq("series_id",body.seriesId).eq("person_id",currentActor.person.id).maybeSingle();
   if(membershipError)throw membershipError;if(!membership?.uploads_replays)return fail(res,403,"Solo el primer jugador del equipo visitante puede guardar las replays.");
   const url=String(body.url||"").trim();if(!/^https:\/\//i.test(url)||url.length>2000)return fail(res,400,"Introduce un enlace HTTPS válido.");
   const {error}=await supabase.from("selectivo_series_players").update({replay_url:url}).eq("id",membership.id);if(error)throw error;
   return res.status(200).json({ok:true,message:"Enlace de replay guardado. Es un respaldo opcional para verificación."});
  }
  if(action==="update_player_tier"){
   if(!validId(body.personId)||!validId(body.tierId))return fail(res,400,"Jugador o Tier no válido.");
   const [{data:profile,error:profileError},{data:season,error:seasonError}]=await Promise.all([
    supabase.from("selectivo_player_profiles").select("person_id,effective_mmr").eq("person_id",body.personId).maybeSingle(),
    supabase.from("seasons").select("id").eq("is_current",true).maybeSingle()
   ]);
   if(profileError)throw profileError;if(seasonError)throw seasonError;if(!profile)return fail(res,404,"No existe perfil del jugador en el Selectivo.");
   if(!season)return fail(res,409,"No hay una temporada FHR vigente para consultar los rangos.");
   const {data:range,error:rangeError}=await supabase.from("season_tier_settings").select("tier_id,mmr_min,mmr_max").eq("season_id",season.id).eq("tier_id",body.tierId).eq("is_active",true).maybeSingle();
   if(rangeError)throw rangeError;if(!range)return fail(res,400,"El Tier seleccionado no está activo en la temporada FHR.");
   if(profile.effective_mmr<range.mmr_min||profile.effective_mmr>range.mmr_max)return fail(res,409,"El MMR efectivo del Selectivo no está dentro del rango oficial de ese Tier.");
   const {data,error}=await supabase.from("selectivo_player_profiles").update({current_tier_id:Number(body.tierId),updated_at:new Date().toISOString()}).eq("person_id",body.personId).select("person_id,current_tier_id").maybeSingle();
   if(error)throw error;if(!data)return fail(res,404,"No existe perfil del jugador en el Selectivo.");
   return res.status(200).json({ok:true,profile:data,message:"Tier del Selectivo actualizado según los rangos oficiales. El MMR y Tier oficial del padrón no fueron modificados."});
  }
  if(action==="report_incident"){
   if(!currentActor.person||!validId(body.seriesId)||!String(body.reason||"").trim())return fail(res,400,"Describe la incidencia.");
   const {data:member,error:memberError}=await supabase.from("selectivo_series_players").select("id").eq("series_id",body.seriesId).eq("person_id",currentActor.person.id).maybeSingle();
   if(memberError)throw memberError;if(!member)return fail(res,403,"Solo un participante puede reportar una incidencia de la serie.");
   const {data,error}=await supabase.from("selectivo_incidents").insert({series_id:body.seriesId,person_id:currentActor.person.id,reported_by:currentActor.user.id,reason:String(body.reason).trim().slice(0,1000)}).select("id,status").single();
   if(error)throw error;return res.status(201).json({ok:true,incident:data});
  }
  if(!currentActor.isAdmin)return fail(res,403,"Solo Administración puede realizar esta acción.");
  if(action==="open_convocation"){
   const {data:existing,error:existingError}=await supabase.from("selectivo_convocations").select("id").eq("status","open").limit(1).maybeSingle();
   if(existingError)throw existingError;if(existing)return fail(res,409,"Ya existe una convocatoria abierta.");
   const {data,error}=await supabase.from("selectivo_convocations").insert({status:"open",opened_by:currentActor.user.id}).select("id,status,opened_at").single();
   if(error)throw error;return res.status(201).json({ok:true,convocation:data});
  }
  if(action==="close_convocation"){
   if(!validId(body.convocationId))return fail(res,400,"Convocatoria no válida.");
   const {data,error}=await supabase.from("selectivo_convocations").update({status:"closed",closed_by:currentActor.user.id,closed_at:new Date().toISOString()}).eq("id",body.convocationId).eq("status","open").select("id,status").maybeSingle();
   if(error)throw error;if(!data)return fail(res,409,"La convocatoria ya está cerrada o no existe.");
   return res.status(200).json({ok:true,convocation:data});
  }
  if(action==="reopen_convocation"){
   if(!validId(body.convocationId))return fail(res,400,"Convocatoria no válida.");
   const {data:conv,error}=await supabase.from("selectivo_convocations").update({status:"open",closed_by:null,closed_at:null}).eq("id",body.convocationId).eq("status","closed").is("generated_at",null).select("id,status").maybeSingle();
   if(error)throw error;if(!conv)return fail(res,409,"Solo puedes reabrir una convocatoria cerrada que aún no haya generado series.");
   return res.status(200).json({ok:true,convocation:conv,message:"Registro reabierto en la misma convocatoria."});
  }
  if(action==="generate_series"){
   if(!validId(body.convocationId))return fail(res,400,"Convocatoria no válida.");
   const {data,error}=await supabase.rpc("fhr_selectivo_generate_series",{p_convocation_id:Number(body.convocationId)});
   if(error)return fail(res,error.code==="P0001"?409:500,error.message||"No fue posible generar las series.");
   return res.status(200).json({ok:true,...data,message:"Series generadas correctamente."});
  }
  if(action==="cancel_series"){
   if(!validId(body.seriesId)||!validId(body.personId)||!String(body.reason||"").trim())return fail(res,400,"Indica serie, jugador responsable y motivo.");
   const {data:series,error:se}=await supabase.from("selectivo_series").select("id,status").eq("id",body.seriesId).maybeSingle();
   if(se)throw se;if(!series||series.status!=="in_progress")return fail(res,409,"La serie no está activa.");
   const {data:member,error:me}=await supabase.from("selectivo_series_players").select("id").eq("series_id",series.id).eq("person_id",body.personId).maybeSingle();
   if(me)throw me;if(!member)return fail(res,400,"El jugador indicado no pertenece a la serie.");
   const {data:ledger,error:le}=await supabase.from("selectivo_mmr_ledger").select("person_id").eq("series_id",series.id);
   if(le)throw le;
   const affected=[...new Set((ledger||[]).map(row=>Number(row.person_id)))];
   const {error:deleteMmr}=await supabase.from("selectivo_mmr_ledger").delete().eq("series_id",series.id);if(deleteMmr)throw deleteMmr;
   const {error:deleteCup}=await supabase.from("selectivo_cup_ledger").delete().eq("series_id",series.id);if(deleteCup)throw deleteCup;
   for(const personId of affected){const [{data:profile,error:pe},{data:remaining,error:re}]=await Promise.all([supabase.from("selectivo_player_profiles").select("initial_mmr").eq("person_id",personId).single(),supabase.from("selectivo_mmr_ledger").select("delta").eq("person_id",personId)]);if(pe)throw pe;if(re)throw re;const restored=Math.max(0,Number(profile.initial_mmr)+(remaining||[]).reduce((sum,row)=>sum+Number(row.delta),0));const {error:ue}=await supabase.from("selectivo_player_profiles").update({effective_mmr:restored,updated_at:new Date().toISOString()}).eq("person_id",personId);if(ue)throw ue;}
   const {error:matchUpdate}=await supabase.from("selectivo_matches").update({status:"cancelled"}).eq("series_id",series.id);if(matchUpdate)throw matchUpdate;
   const {error:seriesUpdate}=await supabase.from("selectivo_series").update({status:"cancelled",cancelled_by:currentActor.user.id,cancellation_reason:String(body.reason).slice(0,1000),cancelled_at:new Date().toISOString()}).eq("id",series.id);if(seriesUpdate)throw seriesUpdate;
   const {error:disableError}=await supabase.from("selectivo_player_profiles").update({disabled_at:new Date().toISOString(),disabled_reason:String(body.reason).slice(0,1000)}).eq("person_id",body.personId);if(disableError)throw disableError;
   return res.status(200).json({ok:true,message:"Serie cancelada; se revirtieron MMR y puntos. El jugador responsable quedó inhabilitado."});
  }
  if(action==="resolve_disputed_match"){
   if(!validId(body.matchId)||!Number.isInteger(body.homeScore)||!Number.isInteger(body.awayScore)||body.homeScore<0||body.awayScore<0||body.homeScore===body.awayScore)return fail(res,400,"Partido o marcador no válido.");
   const {data:match,error:matchError}=await supabase.from("selectivo_matches").select("id,series_id,status").eq("id",body.matchId).maybeSingle();
   if(matchError)throw matchError;if(!match||!["disputed","pending"].includes(match.status))return fail(res,409,"El partido no está pendiente de resolución.");
   const {data:members,error:membersError}=await supabase.from("selectivo_series_players").select("person_id,team_side").eq("series_id",match.series_id);
   if(membersError)throw membersError;const home=members.find(p=>p.team_side==="home"),away=members.find(p=>p.team_side==="away");
   if(!home||!away)return fail(res,409,"La serie no tiene sus dos equipos completos.");
   const reports=[{match_id:match.id,team_side:"home",person_id:home.person_id,home_score:body.homeScore,away_score:body.awayScore},{match_id:match.id,team_side:"away",person_id:away.person_id,home_score:body.homeScore,away_score:body.awayScore}];
   const {error:reportError}=await supabase.from("selectivo_match_reports").upsert(reports,{onConflict:"match_id,team_side"});if(reportError)throw reportError;
   const {data:result,error:rpcError}=await supabase.rpc("fhr_selectivo_submit_result",{p_match_id:match.id,p_person_id:home.person_id,p_home_score:body.homeScore,p_away_score:body.awayScore});
   if(rpcError)throw rpcError;
   return res.status(200).json({ok:true,result,message:"Marcador resuelto por Administración y aplicado al MMR y a Copa Combines."});
  }
  if(action==="review_incident"){
   if(!validId(body.incidentId)||!["upheld","cleared"].includes(body.status))return fail(res,400,"Resolución no válida.");
   const {data:incident,error}=await supabase.from("selectivo_incidents").update({status:body.status,admin_notes:String(body.notes||"").slice(0,1000),reviewed_by:currentActor.user.id,reviewed_at:new Date().toISOString()}).eq("id",body.incidentId).eq("status","pending").select("id,status").maybeSingle();
   if(error)throw error;if(!incident)return fail(res,404,"Incidencia no encontrada o ya resuelta.");
   return res.status(200).json({ok:true,incident});
  }
  if(action==="reenable_player"){
   if(!validId(body.personId))return fail(res,400,"Jugador no válido.");
   const {data,error}=await supabase.from("selectivo_player_profiles").update({disabled_at:null,disabled_reason:null,reenabled_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("person_id",body.personId).not("disabled_at","is",null).select("person_id").maybeSingle();
   if(error)throw error;if(!data)return fail(res,404,"El jugador no está inhabilitado.");
   return res.status(200).json({ok:true,profile:data});
  }
  return fail(res,400,"Acción no reconocida.");
 }catch(error){console.error("Selectivo FHR API error:",error);return fail(res,500,"No fue posible completar la operación del Selectivo.");}
}
