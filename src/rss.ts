// src/rss.ts
import { XMLParser } from 'fast-xml-parser';

export interface Articulo {
	titulo: string;
	enlace: string;
	descripcion: string;
	fecha: string | null;
	fuente: string;
}

const parser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: '@_',
	trimValues: true,
});

// Timeout por feed para no quedarnos colgados si uno no responde
const TIMEOUT_MS = 8000;

async function leerFeed(url: string): Promise<Articulo[]> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

	try {
		const res = await fetch(url, {
			signal: controller.signal,
			headers: {
				'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				Accept: 'application/rss+xml, application/xml, text/xml, */*',
				'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
				Referer: 'https://www.google.com/',
			},
		});

		if (!res.ok) {
			console.warn(`[feed] ${url} → HTTP ${res.status}`);
			return [];
		}

		const xml = await res.text();
		const parsed = parser.parse(xml);

		// RSS 2.0 → parsed.rss.channel.item
		// Atom → parsed.feed.entry
		const items = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? [];

		const lista = Array.isArray(items) ? items : [items];

		return lista
			.map((it: any) => ({
				titulo: limpiar(it.title),
				enlace: extraerEnlace(it),
				descripcion: limpiar(it.description ?? it.summary ?? it['content:encoded'] ?? ''),
				fecha: it.pubDate ?? it.published ?? it.updated ?? null,
				fuente: url,
			}))
			.filter((a) => a.titulo && a.enlace);
	} catch (e) {
		console.warn(`[feed] ${url} → ${(e as Error).message}`);
		return [];
	} finally {
		clearTimeout(timer);
	}
}

function limpiar(v: any): string {
	if (v == null) return '';
	const s = typeof v === 'string' ? v : (v['#text'] ?? '');
	// Quita etiquetas HTML y espacios sobrantes
	return s
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function extraerEnlace(it: any): string {
	if (typeof it.link === 'string') return it.link;
	if (Array.isArray(it.link)) {
		const alt = it.link.find((l: any) => l['@_rel'] === 'alternate' || !l['@_rel']);
		return alt?.['@_href'] ?? '';
	}
	if (it.link?.['@_href']) return it.link['@_href'];
	if (it.guid?.['#text']) return it.guid['#text'];
	if (typeof it.guid === 'string') return it.guid;
	return '';
}

export async function leerTodosLosFeeds(urls: string[]): Promise<Articulo[]> {
	const resultados = await Promise.all(urls.map(leerFeed));
	return resultados.flat();
}
