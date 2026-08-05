// Inicia la transcripción de una reunión en AssemblyAI.
// El cliente la llama con el JWT del usuario tras subir el audio al bucket.
// AssemblyAI avisa por webhook (assemblyai-webhook) cuando termina.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { CORS } from '../_shared/claude.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const { meeting_id } = await req.json();
    if (!meeting_id) return json({ error: 'Falta meeting_id' }, 400);

    const url = Deno.env.get('SUPABASE_URL')!;
    // Cliente con el JWT del usuario: RLS decide qué puede ver.
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'No autenticado' }, 401);

    const { data: meeting, error } = await asUser
      .from('meetings').select('id, owner, audio_path, status').eq('id', meeting_id).single();
    if (error || !meeting) return json({ error: 'Reunión no encontrada' }, 404);
    if (meeting.owner !== user.id) return json({ error: 'Solo el dueño puede transcribir' }, 403);
    if (!meeting.audio_path) return json({ error: 'La reunión no tiene audio' }, 400);

    // Cliente de servicio: URL firmada del audio para AssemblyAI.
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: signed, error: signErr } = await admin.storage
      .from('audios').createSignedUrl(meeting.audio_path, 60 * 60 * 6);
    if (signErr || !signed) return json({ error: 'No se pudo firmar el audio: ' + signErr?.message }, 500);

    const webhookSecret = Deno.env.get('ACTA_WEBHOOK_SECRET')!;
    const webhookUrl = `${url}/functions/v1/assemblyai-webhook?meeting_id=${meeting_id}&secret=${webhookSecret}`;

    const aaiRes = await fetch('https://api.assemblyai.com/v2/transcript', {
      method: 'POST',
      headers: {
        authorization: Deno.env.get('ASSEMBLYAI_API_KEY')!,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        audio_url: signed.signedUrl,
        speech_model: 'universal',      // multilingüe: maneja español/inglés mezclados
        language_detection: true,
        speaker_labels: true,
        speakers_expected: 6,           // cota superior; detecta menos si los hay
        punctuate: true,
        format_text: true,
        webhook_url: webhookUrl,
      }),
    });
    const aai = await aaiRes.json();
    if (!aaiRes.ok || aai.error) {
      await admin.from('meetings').update({ status: 'error', error: 'AssemblyAI: ' + (aai.error ?? aaiRes.status) }).eq('id', meeting_id);
      return json({ error: aai.error ?? `AssemblyAI ${aaiRes.status}` }, 502);
    }

    await admin.from('meetings')
      .update({ status: 'transcribing', transcript_id: aai.id, error: null })
      .eq('id', meeting_id);

    return json({ ok: true, transcript_id: aai.id });
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 500);
  }
});
