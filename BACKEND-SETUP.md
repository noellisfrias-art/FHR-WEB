# Backend FHR en Vercel

El backend vive en el mismo proyecto Vercel que el sitio web. Las funciones de servidor se encuentran en `/api`.

## Variables de entorno

Configurar en Vercel → Project → Settings → Environment Variables:

- `SUPABASE_URL`: URL del proyecto Supabase FHR-DATABASE.
- `SUPABASE_SERVICE_ROLE_KEY`: clave secreta de servidor del proyecto Supabase.

Usar Production, Preview y Development según corresponda. La clave de servicio nunca debe incluirse en archivos públicos, HTML, JavaScript del navegador ni repositorios.

## Comprobación

Después del despliegue, abrir:

`https://fhr-web-one.vercel.app/api/health`

La respuesta debe indicar `ok: true`. Cuando las dos variables estén configuradas, `supabaseConfigured` debe ser `true`.

## Seguridad

- `api/_lib/supabaseAdmin.js` es exclusivamente para funciones de servidor.
- Los endpoints que modifiquen el padrón deberán validar el JWT del usuario con Supabase Auth.
- La identidad de Discord se obtendrá de los claims/identidad verificada por Supabase, nunca de un ID enviado libremente por el navegador.
- No se implementará la vinculación hasta crear y revisar la tabla de códigos y sus permisos/RPC en Supabase.
