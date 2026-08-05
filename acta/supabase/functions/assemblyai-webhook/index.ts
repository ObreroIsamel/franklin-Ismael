// Recibe el aviso de AssemblyAI cuando termina una transcripción,
// guarda las intervenciones y genera el resumen con Claude.
// IMPORTANTE: desplegar con --no-verify-jwt (AssemblyAI no manda JWT);
// la autenticación se hace con el parámetro ?secret=ACTA_WEBHOOK_SECRET.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { generateSummary } from '../_shared/claude.ts';

Deno.serve(async (req) => {
  try {
    const reqUrl = new URL(req.url);
    if (reqUrl.searchParams.get('secret') !== Deno.env.get('ACTA_WEBHOOK_SECRET')) {
      return new Response('forbidden', { status: 403 });
    }
    const meetingId = reqUrl.searchParams.get('meeting_id');
    const payload = await req.json(); // {transcript_id, status}
    if (!meetingId || !payload.transcript_id) return new Response('bad request', { status: 400 });

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    if (payload.status === 'error') {
      await admin.from('meetings')
        .update({ status: 'error', error: 'AssemblyAI reportó un error en la transcripción' })
        .eq('id', meetingId).eq('transcript_id', payload.transcript_id);
      return new Response('ok');
    }
    if (payload.status !== 'completed') return new Response('ok'); // ignorar estados intermedios

    // Descargar la transcripción completa
    const aaiRes = await fetch(`https://api.assemblyai.com/v2/transcript/${payload.transcript_id}`, {
      headers: { authorization: Deno.env.get('ASSEMBLYAI_API_KEY')! },
    });
    const aai = await aaiRes.json();
    if (!aaiRes.ok || aai.status !== 'completed') {
      await admin.from('meetings')
        .update({ status: 'error', error: 'No se pudo descargar la transcripción' })
        .eq('id', meetingId).eq('transcript_id', payload.transcript_id);
      return new Response('ok');
    }

    type AaiUtt = { speaker: string; start: number; end: number; text: string };
    const utterances = (aai.utterances ?? []).map((u: AaiUtt) => ({
      s: u.speaker, t0: u.start, t1: u.end, text: u.text,
    }));
    // Sin diarización (audio muy corto o un solo hablante): un solo bloque.
    if (!utterances.length && aai.text) {
      utterances.push({ s: 'A', t0: 0, t1: aai.audio_duration ? aai.audio_duration * 1000 : 0, text: aai.text });
    }
    const transcript = { language: aai.language_code ?? null, utterances };

    // La verificación de transcript_id evita que un webhook viejo pise una reunión re-transcrita.
    const { data: meeting } = await admin.from('meetings')
      .select('id, title, prep, speakers')
      .eq('id', meetingId).eq('transcript_id', payload.transcript_id).single();
    if (!meeting) return new Response('ok');

    await admin.from('meetings')
      .update({ transcript, status: 'summarizing', duration_secs: aai.audio_duration ?? null })
      .eq('id', meetingId);

    try {
      const summary = await generateSummary(transcript, meeting.speakers, meeting.prep, meeting.title);
      await admin.from('meetings').update({ summary, status: 'ready', error: null }).eq('id', meetingId);
    } catch (e) {
      // La transcripción quedó guardada; solo falló el resumen (se puede regenerar desde la app).
      await admin.from('meetings')
        .update({ status: 'ready', error: 'Resumen no generado: ' + String(e?.message ?? e) })
        .eq('id', meetingId);
    }
    return new Response('ok');
  } catch (e) {
    console.error('webhook error', e);
    return new Response('error', { status: 500 });
  }
});
