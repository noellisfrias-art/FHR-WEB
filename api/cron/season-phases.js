import { getSupabaseAdmin } from "../_lib/supabaseAdmin.js";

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

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ error: "Método no permitido." });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.authorization !== `Bearer ${secret}`) {
    return response.status(401).json({ error: "No autorizado." });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: seasons, error } = await supabase.from("seasons")
      .select("id,name,phase,start_date,playoffs_start_date,end_date");
    if (error) throw error;

    const today = mexicoToday();
    const changes = [];
    for (const season of seasons || []) {
      const phase = phaseForSeason(season, today);
      if (phase === season.phase) continue;
      const { error: updateError } = await supabase.from("seasons")
        .update({ phase, updated_at: new Date().toISOString() })
        .eq("id", season.id);
      if (updateError) throw updateError;
      changes.push({ id: season.id, name: season.name, from: season.phase, to: phase });
    }

    return response.status(200).json({ ok: true, date: today, timezone: "America/Mexico_City", updated: changes.length, changes });
  } catch (error) {
    console.error("FHR season phase cron error:", error);
    return response.status(500).json({ error: "No fue posible actualizar las fases de temporada." });
  }
}
