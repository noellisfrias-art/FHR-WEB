import { getSupabaseAdmin } from "./_lib/supabaseAdmin.js";
import { getAuthenticatedUser, getDiscordUserId } from "./_lib/auth.js";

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
      const [{data:season,error:seasonError},{data:tiers,error:tiersError}]=await Promise.all([
        supabase.from("seasons").select("id,name,season_number,status,phase,is_current").eq("is_current",true).maybeSingle(),
        supabase.from("tiers").select("id,name,sort_order").eq("is_active",true).order("sort_order")
      ]);
      if(seasonError)throw seasonError;if(tiersError)throw tiersError;
      const franchiseIds=[...new Set(actor.staff.map(row=>row.franchise_id))];
      let myFranchises=[];
      if(franchiseIds.length){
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
          .select("id,season_id,franchise_id,tier_id,status,submitted_at,seasons(name),franchises(name),tiers(name)")
          .eq("season_id",season.id).order("submitted_at",{ascending:true});
        if(error)throw error;
        allRegistrations=(data||[]).map(r=>({id:r.id,status:r.status,submitted_at:r.submitted_at,season_name:r.seasons?.name||season.name,franchise_name:r.franchises?.name||"Franquicia",tier_name:r.tiers?.name||"Tier"}));
      }
      return response.status(200).json({ok:true,season:season||null,tiers:tiers||[],myFranchises,registrations,allRegistrations});
    }
    const body=request.body||{};
    if(body.action==="submit"){
      if(!actor.staff.length)return response.status(403).json({error:"Solo GM/AGM de una franquicia activa puede solicitar su inscripción."});
      const franchiseId=Number(body.franchiseId);
      if(!validId(franchiseId)||!actor.staff.some(row=>Number(row.franchise_id)===franchiseId))return response.status(403).json({error:"Solo puedes inscribir una franquicia que tengas asignada como GM/AGM."});
      const {data:season,error:seasonError}=await supabase.from("seasons").select("id,name,status,phase,is_current").eq("is_current",true).maybeSingle();
      if(seasonError)throw seasonError;
      if(!season||season.status!=="active"||season.phase!=="preseason")return response.status(409).json({error:"Las inscripciones solo están abiertas durante la pretemporada de la temporada vigente."});
      const tierIds=[...new Set((Array.isArray(body.tierIds)?body.tierIds:[]).map(Number))];
      if(!tierIds.length||tierIds.some(id=>!Number.isSafeInteger(id)||id<=0))return response.status(400).json({error:"Selecciona al menos un Tier válido."});
      const {data:tiers,error:tiersError}=await supabase.from("tiers").select("id").in("id",tierIds).eq("is_active",true);
      if(tiersError)throw tiersError;if((tiers||[]).length!==tierIds.length)return response.status(400).json({error:"Uno o más Tiers no están disponibles."});
      const {data:alreadyApproved,error:approvedError}=await supabase.from("season_franchise_tier_registrations")
        .select("tier_id").eq("season_id",season.id).eq("franchise_id",franchiseId).in("tier_id",tierIds).eq("status","approved");
      if(approvedError)throw approvedError;
      if((alreadyApproved||[]).length)return response.status(409).json({error:"Uno o más Tiers ya están aprobados. Para modificarlos se requiere intervención administrativa."});
      const rows=tierIds.map(tierId=>({season_id:season.id,franchise_id:franchiseId,tier_id:tierId,status:"pending",submitted_by:auth.user.id,submitted_at:new Date().toISOString(),reviewed_by:null,reviewed_at:null,review_note:null,updated_at:new Date().toISOString()}));
      const {data,error}=await supabase.from("season_franchise_tier_registrations").upsert(rows,{onConflict:"season_id,franchise_id,tier_id"}).select("id,tier_id,status");
      if(error)throw error;
      return response.status(200).json({ok:true,registrations:data||[]});
    }
    if(body.action==="review"){
      if(!isAdmin)return response.status(403).json({error:"Solo administración puede revisar inscripciones."});
      if(!validId(body.registrationId)||!["approved","rejected"].includes(body.status))return response.status(400).json({error:"Solicitud o decisión no válida."});
      const {data,error}=await supabase.from("season_franchise_tier_registrations").update({status:body.status,reviewed_by:auth.user.id,reviewed_at:new Date().toISOString(),review_note:String(body.note||"").slice(0,500),updated_at:new Date().toISOString()})
        .eq("id",body.registrationId).eq("status","pending").select("id,status").maybeSingle();
      if(error)throw error;if(!data)return response.status(409).json({error:"La solicitud ya fue revisada o no existe."});
      return response.status(200).json({ok:true,registration:data});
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
