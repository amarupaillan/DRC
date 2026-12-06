import { z } from 'zod';
import { estadoBiblioteca, fichasParaHallazgo, temaDeRegla } from '@/huecos/conocimiento/fichas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Consulta = z.object({
  ruleCode: z.string().trim().min(1, 'Falta ruleCode.').max(64, 'ruleCode admite hasta 64 caracteres.').regex(/^[A-Za-z0-9_.-]+$/, 'ruleCode admite letras, dígitos, «_», «.» y «-».'),
  message: z.string().max(500, 'message admite hasta 500 caracteres.').default(''),
});

/** GET /api/conocimiento?ruleCode=clearance&message=… → fichas de `knowledge/` que aplican a ese hallazgo, cada una con su fuente. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const consulta = Consulta.safeParse({ ruleCode: params.get('ruleCode') ?? '', message: params.get('message') ?? undefined });
  if (!consulta.success) {
    return Response.json({ error: consulta.error.issues.map((i) => i.message).join(' ') }, { status: 400 });
  }
  const { ruleCode, message } = consulta.data;

  const biblioteca = estadoBiblioteca();
  if (biblioteca.fichas === 0) {
    return Response.json(
      { error: `No carga la biblioteca: ${biblioteca.errores[0] ?? 'knowledge/ no tiene fichas.'}`, fichas: [], biblioteca: { fichas: 0, conFuente: 0 } },
      { status: 503 },
    );
  }

  const fichas = fichasParaHallazgo({ ruleCode, message });
  const tema = temaDeRegla(ruleCode);
  let detalle: string;
  if (fichas.length) detalle = `${fichas.length} ${fichas.length === 1 ? 'ficha' : 'fichas'} con fuente para «${ruleCode}»${tema ? ` (${tema.tema})` : ', encontradas por el mensaje'}.`;
  else if (tema) detalle = `knowledge/ no tiene ficha con fuente para «${ruleCode}» (${tema.tema}).`;
  else detalle = `«${ruleCode}» no está en la tabla de códigos y el mensaje no coincide con ninguna ficha de knowledge/.`;

  return Response.json({
    fichas,
    biblioteca: { fichas: biblioteca.fichas, conFuente: biblioteca.conFuente },
    detalle,
    ...(biblioteca.errores.length ? { erroresBiblioteca: biblioteca.errores } : {}),
  });
}
