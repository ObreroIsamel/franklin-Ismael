// Utilidades compartidas: llamadas a la API de Claude y armado de contexto.

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-5';

export async function askClaude(
  system: string,
  messages: { role: 'user' | 'assistant'; content: string }[],
  maxTokens = 2048,
): Promise<string> {
  const res = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': Deno.env.get('ANTHROPIC_API_KEY') ?? '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Claude API ${res.status}: ${body.slice(0, 500)}`);
  }
  const data = await res.json();
  return (data.content ?? []).filter((b: { type: string }) => b.type === 'text')
    .map((b: { text: string }) => b.text).join('\n');
}

// Extrae el primer objeto JSON de una respuesta (tolera texto alrededor o fences).
export function parseJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('La IA no devolvió JSON');
  return JSON.parse(raw.slice(start, end + 1));
}

type Utterance = { s: string; t0: number; t1: number; text: string };

// Transcripción → texto plano con hablantes renombrados y marcas de tiempo.
export function transcriptToText(
  transcript: { utterances?: Utterance[] } | null,
  speakers: Record<string, string> | null,
): string {
  const utts = transcript?.utterances ?? [];
  const name = (s: string) => speakers?.[s] || `Hablante ${s}`;
  const mmss = (ms: number) => {
    const t = Math.floor(ms / 1000);
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  return utts.map((u) => `[${mmss(u.t0)}] ${name(u.s)}: ${u.text}`).join('\n');
}

export function prepToText(prep: {
  objective?: string;
  attendees?: string[];
  agenda?: string[];
  expected?: string[];
} | null): string {
  if (!prep) return '(No se preparó esta reunión con anticipación.)';
  const lines: string[] = [];
  if (prep.objective) lines.push(`Objetivo: ${prep.objective}`);
  if (prep.attendees?.length) lines.push(`Asistentes: ${prep.attendees.join(', ')}`);
  if (prep.agenda?.length) lines.push(`Agenda planificada:\n- ${prep.agenda.join('\n- ')}`);
  if (prep.expected?.length) lines.push(`Resultados esperados:\n- ${prep.expected.join('\n- ')}`);
  return lines.join('\n') || '(No se preparó esta reunión con anticipación.)';
}

export const SUMMARY_SYSTEM = `Eres el asistente de actas de la app "Acta". Analizas transcripciones de reuniones
de equipos de trabajo (pueden mezclar español e inglés). Respondes SIEMPRE en español,
conservando términos técnicos en inglés tal como se dijeron (p. ej. "supplement", "Xactimate").

Devuelve ÚNICAMENTE un objeto JSON válido, sin texto adicional, con esta forma exacta:
{
  "resumen": "resumen ejecutivo de 2-4 párrafos",
  "temas": ["tema tratado 1", "tema tratado 2"],
  "acuerdos": ["acuerdo 1 (quién acordó qué)", "..."],
  "tareas": [{"texto": "qué hay que hacer", "responsable": "nombre o Hablante X o null", "fecha": "fecha límite si se mencionó o null"}],
  "pendientes": ["tema que quedó abierto o sin decisión", "..."],
  "comparacion": "si hubo preparación previa: qué objetivos/resultados esperados se cumplieron y cuáles no; si no hubo preparación, null"
}

Reglas:
- Atribuye acuerdos y tareas a la persona correcta usando los nombres de hablantes disponibles.
- No inventes tareas ni acuerdos que no estén en la transcripción.
- Si la grabación no parece una reunión (música, ruido), dilo en "resumen" y deja las listas vacías.`;

export async function generateSummary(
  transcript: { utterances?: Utterance[] } | null,
  speakers: Record<string, string> | null,
  prep: Parameters<typeof prepToText>[0],
  title: string,
): Promise<unknown> {
  const text = transcriptToText(transcript, speakers);
  const user = `Reunión: ${title}

PREPARACIÓN PREVIA:
${prepToText(prep)}

TRANSCRIPCIÓN:
${text}`.slice(0, 700_000);
  const answer = await askClaude(SUMMARY_SYSTEM, [{ role: 'user', content: user }], 4096);
  return parseJson(answer);
}
