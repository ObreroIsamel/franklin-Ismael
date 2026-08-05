// Funciones de IA bajo demanda: chat sobre una reunión, asistente de
// preparación de agenda y regeneración del resumen.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  CORS, askClaude, parseJson, transcriptToText, prepToText, generateSummary,
} from '../_shared/claude.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

const CHAT_SYSTEM = `Eres el asistente de la app "Acta". El usuario te pregunta sobre una reunión ya
transcrita. Respondes en español (conserva términos técnicos en inglés tal como se dijeron),
de forma directa y concreta. Cuando cites algo dicho en la reunión, incluye la marca de
tiempo entre corchetes tal como aparece en la transcripción, p. ej. [12:34].
Si la respuesta no está en la transcripción, dilo claramente en lugar de inventar.`;

const PREP_SYSTEM = `Eres el asistente de preparación de reuniones de la app "Acta". A partir del objetivo
y contexto que da el usuario, propones una agenda realista y resultados esperados medibles.
Responde en español. Devuelve ÚNICAMENTE un objeto JSON válido con esta forma:
{
  "agenda": ["punto 1 (con minutos sugeridos)", "..."],
  "expected": ["resultado esperado 1 (acuerdo o decisión concreta)", "..."],
  "consejos": ["consejo breve para dirigir bien esta reunión", "..."]
}
Máximo 6 puntos de agenda, 5 resultados esperados y 3 consejos.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json();
    const url = Deno.env.get('SUPABASE_URL')!;
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'No autenticado' }, 401);

    // ---- Asistente de preparación (no necesita reunión existente) ----
    if (body.mode === 'prep') {
      const { title, objective, attendees, notes } = body;
      if (!objective) return json({ error: 'Falta el objetivo' }, 400);
      const prompt = `Reunión: ${title || '(sin título)'}
Objetivo: ${objective}
Asistentes: ${(attendees ?? []).join(', ') || 'no especificados'}
Contexto adicional: ${notes || 'ninguno'}`;
      const answer = await askClaude(PREP_SYSTEM, [{ role: 'user', content: prompt }], 1500);
      return json({ result: parseJson(answer) });
    }

    // ---- Modos que operan sobre una reunión (RLS valida el acceso) ----
    const { data: meeting, error } = await asUser
      .from('meetings')
      .select('id, title, prep, transcript, speakers, summary, status')
      .eq('id', body.meeting_id).single();
    if (error || !meeting) return json({ error: 'Reunión no encontrada' }, 404);
    if (!meeting.transcript) return json({ error: 'La reunión aún no tiene transcripción' }, 400);

    if (body.mode === 'chat') {
      const history = (body.messages ?? []).slice(-12)
        .filter((m: { role: string }) => m.role === 'user' || m.role === 'assistant')
        .map((m: { role: 'user' | 'assistant'; content: string }) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
      if (!history.length) return json({ error: 'Falta la pregunta' }, 400);

      const context = `CONTEXTO DE LA REUNIÓN "${meeting.title}"

PREPARACIÓN PREVIA:
${prepToText(meeting.prep)}

RESUMEN YA GENERADO:
${meeting.summary ? JSON.stringify(meeting.summary) : '(sin resumen)'}

TRANSCRIPCIÓN COMPLETA:
${transcriptToText(meeting.transcript, meeting.speakers)}`.slice(0, 700_000);

      const answer = await askClaude(
        CHAT_SYSTEM + '\n\n' + context,
        history,
        1500,
      );
      return json({ result: answer });
    }

    if (body.mode === 'resummarize') {
      // El dueño regenera el resumen (p. ej. tras renombrar hablantes).
      const speakers = body.speakers ?? meeting.speakers;
      const summary = await generateSummary(meeting.transcript, speakers, meeting.prep, meeting.title);
      const { error: upErr } = await asUser.from('meetings')
        .update({ summary, speakers, error: null }).eq('id', meeting.id);
      if (upErr) return json({ error: 'Sin permiso para actualizar el resumen' }, 403);
      return json({ result: summary });
    }

    return json({ error: 'Modo no reconocido' }, 400);
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 500);
  }
});
