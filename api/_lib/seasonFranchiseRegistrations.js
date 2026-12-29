import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId } from "./auth.js";

function todayMexico() {
  return new Intl.DateTimeFormat("en-CA", { timeZone:"America/Mexico_City", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date());
}
function validId(value) { return /^\d{1,18}$/.test(String(value ?? "")) && BigInt(value) > 0n; }
async function getActor(supabase, user) {
  if (!getDiscordUserId(user)) return { error:{status:403,message:"Se requiere una identidad verificada de Discord."} };
  const [{data:admin,error:adminError},{data:person,error:personError}] = await Promise.all([
    supabase.from("admin_users").select("role").eq("auth_user_id",user.id).eq("is_active",true).maybeSingle(),
    supabase.from("people").select("id").eq("auth_user_id",user.id).eq("is_active",true).eq("registration_status","approved").maybeSingle()
  ]);
  if(adminError) throw adminError;if(personError) throw personError;
  const staff=[];
  if(person?.id){
    const {data,error}=await supabase.from("franchise_staff").select("franchise_id,role,start_date,end_date")
      .eq("person_id",person.id).eq("is_active",true).in("role",["GM","AGM"]);
    if(error) throw error;
    const today=todayMexico();
    staff.push(...(data||[]).filter(row=>(!row.start_date||row.start_date<=today)&&(!row.end_date||row.end_date>=today)));
  }
  return {adminRole:admin?.role||null,personId:person?.id||null,staff};
}
export default async function handler(request,response){
  response.setHeader("Cache-Control","no-store");
  if(!["GET","POST"].includes(request.method)){response.setHeader("Allow","GET, POST");return response.status(405).json({error:"Método no permitido."});}
  try{
    const auth=await getAuthenticatedUser(request);if(auth.error)return response.status(auth.error.status).json({error:auth.error.message});
    const supabase=getSupabaseAdmin();const actor=await getActor(supabase,auth.user);if(actor.error)return response.status(actor.error.status).json({error:actor.error.message});
    const isAdmin=["super_admin","operations_admin"].includes(actor.adminRole);
    if(request.method==="GET"){
      const {data:season,error:seasonError}=await supabase.from("seasons")
        .select("id,name,season_number,status,phase,is_current").eq("is_current",true).maybeSingle();
      if(seasonError)throw seasonError;
      const {data:tierSettings,error:tiersError}=season?.id
        ? await supabase.from("season_tier_settings").select("tier_id,tier_name,sort_order,is_active")
            .eq("season_id",season.id).eq("is_active",true).order("sort_order")
        : {data:[],error:null};
      if(tiersError)throw tiersError;
      const tiers=(tierSettings||[]).map(t=>({id:t.tier_id,name:t.tier_name,sort_order:t.sort_order}));
      let franchiseIds=[...new Set(actor.staff.map(row=>row.franchise_id))];
      let myFranchises=[];
      if(actor.adminRole==="super_admin"){
        const {data,error}=await supabase.from("franchises").select("id,name").eq("is_active",true).order("name");
        if(error)throw error;
        myFranchises=(data||[]).map(f=>({...f,role:"Super Admin"}));
        franchiseIds=myFranchises.map(f=>f.id);
      } else if(franchiseIds.length){
        const {data,error}=await supabase.from("franchises").select("id,name").in("id",franchiseIds).eq("is_active",true).order("name");
        if(error)throw error;
        myFranchises=(data||[]).map(f=>({...f,role:actor.staff.find(s=>Number(s.franchise_id)===Number(f.id))?.role||"GM/AGM"}));
      }
      let registrations=[];
      if(season?.id && franchiseIds.length){
        const {data,error}=await supabase.from("season_franchise_tier_registrations").select("id,season_id,franchise_id,tier_id,status,submitted_at,review_note")
          .eq("season_id",season.id).in("franchise_id",franchiseIds).order("tier_id");
        if(error)throw error;registrations=data||[];
      }
      const tierNames=new Map((tiers||[]).map(t=>[Number(t.id),t.name]));
      registrations=registrations.map(r=>({...r,tier_name:tierNames.get(Number(r.tier_id))||"Tier"}));
      let allRegistrations=[];
      if(isAdmin && season?.id){
        const {data,error}=await supabase.from("season_franchise_tier_registrations")
          .select("id,season_id,franchise_id,tier_id,status,submitted_at,franchises(name)")
          .eq("season_id",season.id).order("submitted_at",{ascending:true});
        if(error)throw error;
        allRegistrations=(data||[]).map(r=>({id:r.id,season_id:r.season_id,franchise_id:r.franchise_id,tier_id:r.tier_id,status:r.status,submitted_at:r.submitted_at,season_name:season.name,franchise_name:r.franchises?.name||"Franquicia",tier_name:tierNames.get(Number(r.tier_id))||"Tier"}));
      }
      return response.status(200).json({ok:true,season:season||null,tiers:tiers||[],myFranchises,registrations,allRegistrations});
    }
    const body=request.body||{};
    if(body.action==="submit"){
      const isSuperAdmin=actor.adminRole==="super_admin";
      const franchiseId=Number(body.franchiseId);
      if(!isSuperAdmin && !actor.staff.length)return response.status(403).json({error:"Solo GM/AGM de una franquicia activa puede solicitar su inscripción."});
      if(!validId(franchiseId)||(!isSuperAdmin&&!actor.staff.some(row=>Number(row.franchise_id)===franchiseId)))return response.status(403).json({error:"Solo puedes inscribir una franquicia que tengas asignada como GM/AGM."});
      if(isSuperAdmin){
        const {data:franchise,error:franchiseError}=await supabase.from("franchises").select("id").eq("id",franchiseId).eq("is_active",true).maybeSingle();
        if(franchiseError)throw franchiseError;
        if(!franchise)return response.status(404).json({error:"La franquicia no existe o está inactiva."});
      }
      const {data:season,error:seasonError}=await supabase.from("seasons").select("id,name,status,phase,is_current").eq("is_current",true).maybeSingle();
      if(seasonError)throw seasonError;
      if(!season||season.status!=="active"||season.phase!=="preseason")return response.status(409).json({error:"Las inscripciones solo están abiertas durante la pretemporada de la temporada vigente."});
      const tierIds=[...new Set((Array.isArray(body.tierIds)?body.tierIds:[]).map(Number))];
      if(!tierIds.length||tierIds.some(id=>!Number.isSafeInteger(id)||id<=0))return response.status(400).json({error:"Selecciona al menos un Tier válido."});
      const {data:tiers,error:tiersError}=await supabase.from("season_tier_settings")
        .select("tier_id").eq("season_id",season.id).eq("is_active",true).in("tier_id",tierIds);
      if(tiersError)throw tiersError;
      if((tiers||[]).length!==tierIds.length)return response.status(400).json({error:"Uno o más Tiers no están disponibles en esta temporada."});
      const now=new Date().toISOString();
      const {error:withdrawError}=await supabase.from("season_franchise_tier_registrations")
        .update({status:"withdrawn",updated_at:now}).eq("season_id",season.id).eq("franchise_id",franchiseId).eq("status","registered");
      if(withdrawError)throw withdrawError;
      const rows=tierIds.map(tierId=>({season_id:season.id,franchise_id:franchiseId,tier_id:tierId,status:"registered",submitted_by:auth.user.id,submitted_at:now,reviewed_by:null,reviewed_at:null,review_note:null,updated_at:now}));
      const {data,error}=await supabase.from("season_franchise_tier_registrations").upsert(rows,{onConflict:"season_id,franchise_id,tier_id"}).select("id,tier_id,status");
      if(error)throw error;
      return response.status(200).json({ok:true,registrations:data||[]});
    }
    if(body.action==="withdraw_registration"){
      if(!isAdmin)return response.status(403).json({error:"Solo administración puede retirar una inscripción."});
      const registrationId=body.registrationId;
      if(!validId(registrationId))return response.status(400).json({error:"Inscripción no válida."});
      const {data:season,error:seasonError}=await supabase.from("seasons").select("id,status,phase,is_current").eq("is_current",true).maybeSingle();
      if(seasonError)throw seasonError;
      if(!season||season.status!=="active"||season.phase!=="preseason")return response.status(409).json({error:"Las inscripciones solo se pueden corregir durante la pretemporada."});
      const {data:registration,error:registrationError}=await supabase.from("season_franchise_tier_registrations")
        .select("id,status,season_id").eq("id",registrationId).eq("season_id",season.id).maybeSingle();
      if(registrationError)throw registrationError;
      if(!registration)return response.status(404).json({error:"No se encontró esa inscripción en la temporada vigente."});
      if(registration.status!=="registered")return response.status(409).json({error:"Esta inscripción ya no está activa."});
      const now=new Date().toISOString();
      const {data:updated,error:updateError}=await supabase.from("season_franchise_tier_registrations")
        .update({status:"withdrawn",reviewed_by:auth.user.id,reviewed_at:now,review_note:"Retirada por administración: inscripción registrada por error.",updated_at:now})
        .eq("id",registrationId).eq("status","registered").select("id,status").maybeSingle();
      if(updateError)throw updateError;
      if(!updated)return response.status(409).json({error:"La inscripción cambió mientras se procesaba. Actualiza la lista."});
      return response.status(200).json({ok:true,registration:updated});
    }
    if(body.action==="review"){
      return response.status(410).json({error:"Las inscripciones ordinarias las realizan directamente los GM/AGM; no requieren aprobación administrativa."});
    }
    if(body.action==="create_franchise"){
      if(actor.adminRole!=="super_admin")return response.status(403).json({error:"Solo Super Admin puede registrar nuevas franquicias."});
      const name=String(body.name||"").trim().replace(/\s+/g," ");
      const shortName=String(body.shortName||"").trim().replace(/\s+/g," ");
      if(name.length<3||name.length>80||shortName.length<2||shortName.length>16)return response.status(400).json({error:"Nombre (3–80) y nombre corto (2–16) son obligatorios."});
      const [{data:duplicateName,error:nameError},{data:duplicateShort,error:shortError}]=await Promise.all([
        supabase.from("franchises").select("id").ilike("name",name).maybeSingle(),
        supabase.from("franchises").select("id").ilike("short_name",shortName).maybeSingle()
      ]);
      if(nameError)throw nameError;if(shortError)throw shortError;
      if(duplicateName||duplicateShort)return response.status(409).json({error:"Ya existe una franquicia con ese nombre o siglas."});
      const {data:franchise,error:insertError}=await supabase.from("franchises").insert({name,short_name:shortName,is_active:true,updated_at:new Date().toISOString()}).select("id,name,short_name").single();
      if(insertError)throw insertError;
      const {data:tiers,error:tiersError}=await supabase.from("tiers").select("id,name").eq("is_active",true).order("sort_order");
      if(tiersError){await supabase.from("franchises").delete().eq("id",franchise.id);throw tiersError;}
      const teams=(tiers||[]).map(tier=>({franchise_id:franchise.id,tier_id:tier.id,name:franchise.name+" "+tier.name,is_active:true,updated_at:new Date().toISOString()}));
      const {error:teamError}=await supabase.from("teams").insert(teams);
      if(teamError){await supabase.from("franchises").delete().eq("id",franchise.id);throw teamError;}
      return response.status(201).json({ok:true,franchise,teams_created:teams.length});
    }
    return response.status(400).json({error:"Acción no reconocida."});
  }catch(error){
    console.error("FHR season franchise registration error:",error);
    return response.status(500).json({error:"No fue posible gestionar las inscripciones de franquicia."});
  }
}
