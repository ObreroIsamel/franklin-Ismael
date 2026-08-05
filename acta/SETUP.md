# Acta · Guía de puesta en marcha

## Enlaces rápidos

- **La app publicada**: https://obreroisamel.github.io/franklin-Ismael/acta/
- **Activar GitHub Pages**: https://github.com/ObreroIsamel/franklin-Ismael/settings/pages
- **Editar `config.js` desde el navegador**: https://github.com/ObreroIsamel/franklin-Ismael/edit/main/acta/config.js
- **Crear proyecto Supabase**: https://supabase.com/dashboard
- **Llave de AssemblyAI**: https://www.assemblyai.com/app (crear cuenta: https://www.assemblyai.com/dashboard/signup)
- **Llave de Anthropic (Claude)**: https://console.anthropic.com/settings/keys (crear cuenta: https://console.anthropic.com)
- **Instalar la CLI de Supabase**: https://supabase.com/docs/guides/cli

La app funciona en dos modos:

- **Modo demo** (sin configurar nada): abre `index.html` y toca "Probar en modo demo".
  Todo se guarda en el dispositivo y la IA es simulada. Sirve para conocer la app.
- **Modo nube** (el real): cuentas, sincronización entre dispositivos, transcripción con
  AssemblyAI y actas/chat con Claude. Requiere los pasos de abajo (~30 minutos, una sola vez).

## Lo que necesitas crear (3 cuentas)

| Servicio | Para qué | Costo |
|---|---|---|
| [supabase.com](https://supabase.com) | Cuentas, base de datos, audios, funciones | Gratis (plan Free) |
| [assemblyai.com](https://www.assemblyai.com) | Transcripción con hablantes (es/en) | ~$0.30 USD por hora de audio |
| [console.anthropic.com](https://console.anthropic.com) | Actas, chat y agenda con Claude | Centavos por reunión |

## Paso 1 · Proyecto Supabase

1. Crea una cuenta en supabase.com y un proyecto nuevo (región `us-east-1` va bien).
2. Ve a **SQL Editor → New query**, pega TODO el contenido de `supabase/schema.sql` y ejecuta (**Run**).
   Esto crea las tablas, las reglas de seguridad (RLS) y el bucket de audios.
3. (Recomendado) En **Authentication → Sign In / Providers → Email**, desactiva
   **"Confirm email"** para que el equipo pueda entrar sin verificar el correo.
4. En **Project Settings → API** copia:
   - `Project URL`
   - `anon public` key

## Paso 2 · Conectar la app

Edita `config.js` y pega los dos valores:

```js
window.ACTA_CONFIG = {
  SUPABASE_URL: 'https://TU-PROYECTO.supabase.co',
  SUPABASE_ANON_KEY: 'eyJ...',
};
```

> La anon key es pública por diseño; la seguridad la dan las políticas RLS del esquema.

## Paso 3 · Desplegar las funciones de IA

Necesitas la [CLI de Supabase](https://supabase.com/docs/guides/cli) (una sola vez, desde
cualquier computadora con la carpeta del proyecto):

```bash
# dentro de la carpeta acta/
supabase login
supabase link --project-ref TU-PROYECTO-REF   # el ref aparece en la URL del proyecto

# llaves secretas (solo viven en el servidor)
supabase secrets set ASSEMBLYAI_API_KEY=tu_llave_de_assemblyai
supabase secrets set ANTHROPIC_API_KEY=tu_llave_de_anthropic
supabase secrets set ACTA_WEBHOOK_SECRET=$(openssl rand -hex 24)

# desplegar las tres funciones
supabase functions deploy transcribe
supabase functions deploy ai
supabase functions deploy assemblyai-webhook --no-verify-jwt
```

> `--no-verify-jwt` solo en el webhook: AssemblyAI no manda token de Supabase;
> ese endpoint se protege con `ACTA_WEBHOOK_SECRET`.

## Paso 4 · Publicar la app

Cualquier hosting de archivos estáticos sirve. Con **GitHub Pages**:

1. Sube esta carpeta a un repositorio.
2. En GitHub: **Settings → Pages → Deploy from a branch → main** (carpeta raíz o `/acta`).
3. Abre la URL que te da GitHub desde el teléfono y usa **"Añadir a pantalla de inicio"**:
   la app queda instalada como cualquier otra.

> El micrófono solo funciona sobre **HTTPS** (GitHub Pages ya lo es) o en `localhost`.

## Paso 5 · Equipo

1. Cada persona crea su cuenta desde la pantalla de inicio de la app.
2. Uno crea el equipo en la pestaña **Equipo** y comparte el **código de invitación**.
3. Los demás tocan "Unirme con un código". Listo: las reuniones que se marquen como
   compartidas (menú `⋯` de la reunión) las ve todo el equipo, con su acta, chat y tareas.

## Problemas comunes

- **"No se pudo acceder al micrófono"** → la página debe abrirse por HTTPS y hay que
  aceptar el permiso del navegador. En iPhone: Ajustes → Safari → Micrófono.
- **La transcripción se queda en "Transcribiendo…"** → revisa que las 3 funciones estén
  desplegadas y que `ASSEMBLYAI_API_KEY` y `ACTA_WEBHOOK_SECRET` estén configuradas
  (Supabase → Edge Functions → Logs muestra el error exacto).
- **El resumen no aparece pero la transcripción sí** → suele ser la `ANTHROPIC_API_KEY`;
  usa el botón "Regenerar acta con IA" tras corregirla.
- **Cuota de almacenamiento** → el plan Free de Supabase incluye 1 GB de archivos
  (~60-100 horas de audio comprimido). Puedes borrar reuniones viejas desde la app.
