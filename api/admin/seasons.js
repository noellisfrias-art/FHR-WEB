import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";
import { getAuthenticatedUser, requireFhrAdmin } from "../_lib/auth.js";
import seasonTierSettingsHandler from "../_lib/seasonTierSettings.js";

function mexicoToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}

function phaseForSeason(season, today) {
  if (season.end_date && today > season.end_date) return "closing";
  if (season.playoffs_start_date && today >= season.playoffs_start_date) return "playoffs";
  if (season.start_date && today >= season.start_date) return "regular_season";
  return "preseason";
}

function validDate(value) {
  return value === null || value === "" || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function validId(value) {
  return /^\d{1,18}$/.test(String(value ?? "")) && BigInt(value) > 0n;
}

export default async function handler(request, response) {
  if (request.query?.handler === "season-tier-settings") return seasonTierSettingsHandler(request, response);
  response.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST", "PUT"].includes(request.method)) {
    response.setHeader("Allow", "GET, POST, PUT");
    return response.status(405).json({ error: "Método no permitido." });
  }

  try {
    if (String(request.query?.cron || "") === "1") {
      const secret = process.env.CRON_SECRET;
      if (!secret || request.headers.authorization !== `Bearer ${secret}`) {
        return response.status(401).json({ error: "No autorizado." });
      }
      if (request.method !== "GET") {
        response.setHeader("Allow", "GET");
        return response.status(405).json({ error: "Método no permitido." });
      }
      const supabase = getSupabaseAdmin();
      const { data: scheduledSeasons, error: scheduledError } = await supabase.from("seasons")
        .select("id,name,phase,start_date,playoffs_start_date,end_date");
      if (scheduledError) throw scheduledError;
      const today = mexicoToday();
      const changes = [];
      for (const season of scheduledSeasons || []) {
        const phase = phaseForSeason(season, today);
        if (phase === season.phase) continue;
        const { error: updateError } = await supabase.from("seasons")
          .update({ phase, updated_at: new Date().toISOString() }).eq("id", season.id);
        if (updateError) throw updateError;
        changes.push({ id: season.id, name: season.name, from: season.phase, to: phase });
      }
      return response.status(200).json({
        ok: true, date: today, timezone: "America/Mexico_City",
        updated: changes.length, changes
      });
    }

    const auth = await getAuthenticatedUser(request);
    if (auth.error) return response.status(auth.error.status).json({ error: auth.error.message });
    const authorization = await requireFhrAdmin(auth.user);
    if (authorization.error) return response.status(authorization.error.status).json({ error: authorization.error.message });
    if (authorization.role !== "super_admin") {
      return response.status(403).json({ error: "Solo Super Admin puede gestionar temporadas." });
    }

    const supabase = getSupabaseAdmin();
    if (request.method === "GET") {
      const { data, error } = await supabase.from("seasons")
        .select("id,name,season_number,start_date,playoffs_start_date,end_date,status,is_current,draft_status,phase,updated_at")
        .order("season_number", { ascending: true });
      if (error) throw error;
      const today = mexicoToday();
      const seasons = data || [];
      for (const season of seasons) {
        const nextPhase = phaseForSeason(season, today);
        if (season.phase !== nextPhase) {
          const { error: updateError } = await supabase.from("seasons")
            .update({ phase: nextPhase, updated_at: new Date().toISOString() })
            .eq("id", season.id);
          if (updateError) throw updateError;
          season.phase = nextPhase;
        }
      }
      return response.status(200).json({ ok: true, today, timezone: "America/Mexico_City", seasons });
    }

    const body = request.body || {};
    const isCreate = request.method === "POST";
    const id = body.id;
    if (!isCreate && !validId(id)) return response.status(400).json({ error: "Identificador de temporada no válido." });

    const name = String(body.name || "").trim();
    const seasonNumber = Number(body.season_number);
    const startDate = body.start_date || null;
    const playoffsDate = body.playoffs_start_date || null;
    const endDate = body.end_date || null;
    const status = body.status || (isCreate ? "upcoming" : undefined);
    const draftStatus = body.draft_status || (isCreate ? "pending" : undefined);
    const makeCurrent = Boolean(body.is_current);

    if (!name || name.length > 80 || !Number.isInteger(seasonNumber) || seasonNumber < 0 || seasonNumber > 999) {
      return response.status(400).json({ error: "Nombre o número de temporada no válido." });
    }
    if (![startDate, playoffsDate, endDate].every(validDate)) {
      return response.status(400).json({ error: "Las fechas deben usar el formato AAAA-MM-DD." });
    }
    if (startDate && playoffsDate && playoffsDate < startDate) {
      return response.status(400).json({ error: "Playoffs no puede comenzar antes de la temporada regular." });
    }
    if (playoffsDate && endDate && endDate < playoffsDate) {
      return response.status(400).json({ error: "El cierre no puede ser anterior al inicio de playoffs." });
    }
    if (startDate && endDate && endDate < startDate) {
      return response.status(400).json({ error: "El cierre no puede ser anterior al inicio de temporada." });
    }
    if (status && !["upcoming", "active", "completed"].includes(status)) {
      return response.status(400).json({ error: "Estado administrativo no válido." });
    }
    if (draftStatus && !["pending", "in_progress", "completed"].includes(draftStatus)) {
      return response.status(400).json({ error: "Estado de Draft no válido." });
    }
    if (makeCurrent && status !== "active") {
      return response.status(400).json({ error: "Una temporada actual debe estar administrativamente activa." });
    }

    const payload = {
      name, season_number: seasonNumber, start_date: startDate,
      playoffs_start_date: playoffsDate, end_date: endDate,
      status, is_current: false, draft_status: draftStatus,
      phase: "preseason", updated_at: new Date().toISOString()
    };
    if (isCreate && (status === "active" || makeCurrent)) {
      return response.status(400).json({ error: "Crea la temporada como próxima; después podrás activarla desde el panel." });
    }
    if (!isCreate) {
      const { data: existingSeason, error: existingSeasonError } = await supabase.from("seasons")
        .select("id,is_current").eq("id", id).maybeSingle();
      if (existingSeasonError) throw existingSeasonError;
      if (!existingSeason) return response.status(404).json({ error: "La temporada no existe." });
      if (existingSeason.is_current && !makeCurrent) {
        return response.status(409).json({
          error: "Primero establece otra temporada como actual. La liga debe conservar siempre una temporada vigente."
        });
      }
    }

    let result;
    if (isCreate) {
      const { data, error } = await supabase.from("seasons").insert(payload)
        .select("id,name,season_number,start_date,playoffs_start_date,end_date,status,is_current,draft_status,phase").single();
      if (error) throw error;
      result = data;
    } else {
      const { data, error } = await supabase.from("seasons").update(payload).eq("id", id)
        .select("id,name,season_number,start_date,playoffs_start_date,end_date,status,is_current,draft_status,phase").maybeSingle();
      if (error) throw error;
      if (!data) return response.status(404).json({ error: "La temporada no existe." });
      result = data;
    }
    if (makeCurrent) {
      const { error: currentError } = await supabase.rpc("fhr_set_current_season", {
        p_season_id: result.id
      });
      if (currentError) throw currentError;
      result.is_current = true;
    }

    result.phase = phaseForSeason(result, mexicoToday());
    if (result.phase !== "preseason") {
      const { error } = await supabase.from("seasons").update({ phase: result.phase }).eq("id", result.id);
      if (error) throw error;
    }
    return response.status(200).json({ ok: true, season: result });
  } catch (error) {
    console.error("FHR season management error:", error);
    return response.status(500).json({ error: "No fue posible guardar la configuración de temporada." });
  }
}
