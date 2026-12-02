import { FEEDS } from './feeds';
import { leerTodosLosFeeds } from './rss';
import { PROMPTS } from './prompts';
import { generarDigest } from './ia';
import { generarHtml } from './html';

export interface Env {
	RESEND_API_KEY: string;
	WORKER_TRIGGER_TOKEN: string;
	DESTINATARIO_TECH: string;
	DESTINATARIO_CULTURA: string;
	DB: D1Database;
	AI: Ai;
}

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const auth = request.headers.get('Authorization');
		if (auth !== `Bearer ${env.WORKER_TRIGGER_TOKEN}`) {
			return new Response('No autorizado', { status: 401 });
		}

		const url = new URL(request.url);
		const edicion = url.searchParams.get('edicion');
		if (edicion !== 'tech' && edicion !== 'cultura') {
			return new Response('Usa ?edicion=tech o ?edicion=cultura', { status: 400 });
		}

		// Endpoints de diagnóstico (mantener para depurar)
		if (url.searchParams.get('debug') === 'feeds') {
			const articulos = await leerTodosLosFeeds(FEEDS[edicion]);
			const porFuente = FEEDS[edicion].map((f) => ({
				fuente: f,
				articulos: articulos.filter((a) => a.fuente === f).length,
			}));
			return new Response(JSON.stringify({ edicion, total: articulos.length, porFuente }, null, 2), {
				headers: { 'Content-Type': 'application/json' },
			});
		}

		if (url.searchParams.get('debug') === 'ia') {
			const t0 = Date.now();
			const articulos = await leerTodosLosFeeds(FEEDS[edicion]);
			const { items, enviados } = await generarDigest(articulos, PROMPTS[edicion], env.AI);
			return new Response(
				JSON.stringify(
					{
						edicion,
						articulosLeidos: articulos.length,
						articulosEnviadosALaIa: enviados,
						noticiasGeneradas: items.length,
						duracionMs: Date.now() - t0,
						items,
					},
					null,
					2,
				),
				{ headers: { 'Content-Type': 'application/json' } },
			);
		}

		// Flujo real: 202 + proceso en background
		ctx.waitUntil(procesar(edicion, env));
		return new Response(JSON.stringify({ status: 'accepted', edicion }), {
			status: 202,
			headers: { 'Content-Type': 'application/json' },
		});
	},
} satisfies ExportedHandler<Env>;

async function procesar(edicion: 'tech' | 'cultura', env: Env) {
	const fecha = new Date().toISOString().slice(0, 10);
	const t0 = Date.now();

	const destinatario = edicion === 'tech' ? env.DESTINATARIO_TECH : env.DESTINATARIO_CULTURA;
	const remitente = 'digest@morartstudio.com';

	// 1. Leer feeds
	const articulos = await leerTodosLosFeeds(FEEDS[edicion]);
	console.log(`[${edicion}] feeds: ${articulos.length} artículos`);

	// 2. IA
	const { items } = await generarDigest(articulos, PROMPTS[edicion], env.AI);
	console.log(`[${edicion}] IA: ${items.length} noticias (${Date.now() - t0} ms)`);

	// 3. D1
	await env.DB.prepare(
		`INSERT INTO digest (fecha, edicion, contenido) VALUES (?, ?, ?)
              ON CONFLICT(fecha, edicion) DO UPDATE SET contenido = excluded.contenido`,
	)
		.bind(fecha, edicion, JSON.stringify(items))
		.run();
	console.log(`[${edicion}] D1: guardado digest ${fecha}/${edicion}`);

	// 4. HTML
	const html = generarHtml(items, edicion);
	const htmlBase64 = btoa(unescape(encodeURIComponent(html)));

	// 5. Resend
	const res = await fetch('https://api.resend.com/emails', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${env.RESEND_API_KEY}`,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			from: remitente,
			to: destinatario,
			subject: `Noticiero ${edicion === 'tech' ? 'Tech & IA' : 'Cultura'} — ${fecha}`,
			html: `<p>Adjunto encontrarás el digest de hoy (${items.length} noticias).</p>`,
			attachments: [{ filename: `noticiero-${edicion}-${fecha}.html`, content: htmlBase64 }],
		}),
	});

	if (!res.ok) {
		console.error(`[${edicion}] Resend ${res.status}: ${await res.text()}`);
		return;
	}
	const data = await res.json();
	console.log(`[${edicion}] Resend OK: ${data.id} (total ${Date.now() - t0} ms)`);
}
