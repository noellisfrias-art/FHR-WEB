export default function handler(_request, response) {
  const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL);
  const hasSecretKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  response.setHeader("Cache-Control", "no-store");
  response.status(200).json({
    ok: true,
    service: "fhr-api",
    environment: process.env.VERCEL_ENV || "unknown",
    diagnostics: {
      supabaseUrlPresent: hasSupabaseUrl,
      secretKeyPresent: hasSecretKey
    },
    supabaseConfigured: hasSupabaseUrl && hasSecretKey
  });
}
