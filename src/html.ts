// src/html.ts
import type { ItemDigest } from './ia';

const NOMBRE: Record<'tech' | 'cultura', string> = {
	tech: 'Tech & IA',
	cultura: 'Cultura & Estilo',
};

export function generarHtml(items: ItemDigest[], edicion: 'tech' | 'cultura'): string {
	const fecha = new Date().toLocaleDateString('es-ES', {
		weekday: 'long',
		year: 'numeric',
		month: 'long',
		day: 'numeric',
	});

	const noticias = items
		.map(
			(it) => `
    <article style="margin-bottom: 28px; padding-bottom: 20px; border-bottom: 1px solid #ddd;">
      <div style="font-size: 12px; color: #666; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">
        ${escapeHtml(it.tema)}
      </div>
      <h2 style="font-size: 22px; margin: 0 0 10px 0; line-height: 1.25; color: #111;">
        ${escapeHtml(it.titular)}
      </h2>
      <p style="font-size: 16px; line-height: 1.55; margin: 0 0 8px 0; color: #333;">
        ${escapeHtml(it.resumen)}
      </p>
      <p style="font-size: 13px; color: #777; margin: 0;">
        Fuente: <a href="${escapeHtml(it.fuente)}" style="color: #06c; text-decoration: none;">${escapeHtml(hostname(it.fuente))}</a>
      </p>
    </article>
  `,
		)
		.join('');

	return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Noticiero ${NOMBRE[edicion]} — ${fecha}</title>
</head>
<body style="font-family: Georgia, 'Times New Roman', serif; max-width: 720px; margin: 0 auto; padding: 20px; color: #222;">
  <header style="border-bottom: 3px solid #111; padding-bottom: 16px; margin-bottom: 28px;">
    <h1 style="font-size: 30px; margin: 0 0 6px 0; color: #111;">Noticiero ${NOMBRE[edicion]}</h1>
    <p style="font-size: 14px; color: #666; margin: 0;">${fecha} · ${items.length} noticias</p>
  </header>
  ${noticias}
  <footer style="margin-top: 40px; padding-top: 16px; border-top: 1px solid #ddd; font-size: 12px; color: #999; text-align: center;">
    Generado automáticamente · morartstudio.com
  </footer>
</body>
</html>`;
}

function escapeHtml(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function hostname(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return url;
	}
}
