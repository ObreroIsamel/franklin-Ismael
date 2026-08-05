# 🎙️ Acta · Reuniones con IA

PWA para grabar reuniones presenciales de 2-6 personas (o subir audios existentes),
transcribirlas con separación de hablantes (español/inglés mezclados) y convertirlas
en un **acta**: resumen, acuerdos, tareas con responsable y pendientes — con un chat de IA
para preguntarle lo que sea a cada reunión.

## Funciones

- **Grabadora a prueba de fallos**: guarda el audio en el dispositivo cada 5 segundos;
  si la app se cierra, la grabación se recupera.
- **Subir audios** (mp3, m4a, wav, ogg/opus de WhatsApp…) a la misma tubería.
- **Transcripción con diarización** (AssemblyAI): quién dijo qué, con marcas de tiempo;
  renombra los hablantes una vez y toda el acta usa los nombres.
- **Acta automática** (Claude): resumen, temas, acuerdos, tareas (responsable + fecha),
  pendientes, y comparación contra lo planificado.
- **Preparación con IA**: define el objetivo antes de la reunión y la IA propone agenda
  y resultados esperados; después el acta compara lo esperado contra lo acordado.
- **Chat con cada reunión**, con citas [mm:ss] que saltan al audio.
- **Tareas agregadas** de todas las reuniones en una sola pestaña.
- **Equipo**: cuentas individuales (Supabase Auth), código de invitación, reuniones
  compartidas y sincronizadas en todos los dispositivos.
- **Modo demo** sin configuración, con datos de ejemplo e IA simulada.

## Estructura

```
acta/
├── index.html                 interfaz (una sola página)
├── app.js                     lógica: grabación, sync, IA, equipo
├── config.js                  ← pega aquí tu URL y anon key de Supabase
├── sw.js, manifest.webmanifest, icon-*.png   PWA
└── supabase/
    ├── schema.sql             tablas + seguridad RLS + bucket de audios
    └── functions/
        ├── transcribe/        inicia la transcripción en AssemblyAI
        ├── assemblyai-webhook/ recibe el resultado y genera el acta con Claude
        ├── ai/                chat, asistente de agenda, regenerar acta
        └── _shared/claude.ts  utilidades comunes (API de Claude)
```

## Puesta en marcha

Ver **[SETUP.md](SETUP.md)** — 5 pasos: proyecto Supabase → `config.js` →
desplegar funciones → publicar (GitHub Pages) → invitar al equipo.
