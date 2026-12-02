// src/ia.ts
import type { Articulo } from './rss';

export interface ItemDigest {
	titular: string;
	resumen: string;
	tema: string;
	fuente: string;
}

const MODELO = '@cf/meta/llama-3.1-8b-instruct-fast';

export function prefiltrar(articulos: Articulo[], maxPorFuente = 6, maxTotal = 25): Articulo[] {
	const ahora = Date.now();
	const sieteDias = 7 * 24 * 60 * 60 * 1000;

	const recientes = articulos.filter((a) => {
		if (!a.fecha) return true;
		const t = Date.parse(a.fecha);
		if (isNaN(t)) return true;
		return ahora - t <= sieteDias;
	});

	recientes.sort((a, b) => {
		const ta = a.fecha ? Date.parse(a.fecha) : 0;
		const tb = b.fecha ? Date.parse(b.fecha) : 0;
		return (isNaN(tb) ? 0 : tb) - (isNaN(ta) ? 0 : ta);
	});

	const porFuente = new Map<string, number>();
	const seleccion: Articulo[] = [];
	for (const a of recientes) {
		const n = porFuente.get(a.fuente) ?? 0;
		if (n >= maxPorFuente) continue;
		porFuente.set(a.fuente, n + 1);
		seleccion.push({ ...a, descripcion: a.descripcion.slice(0, 300) });
		if (seleccion.length >= maxTotal) break;
	}
	return seleccion;
}

export async function generarDigest(
	articulos: Articulo[],
	promptTemplate: string,
	ai: Ai,
): Promise<{ items: ItemDigest[]; enviados: number }> {
	const recortados = prefiltrar(articulos);
	const listaParaPrompt = recortados.map((a) => ({
		titular: a.titulo,
		descripcion: a.descripcion,
		fecha: a.fecha,
		fuente: a.fuente,
	}));
	const prompt = promptTemplate.replace('{ARTICULOS}', JSON.stringify(listaParaPrompt, null, 2));

	// Esquema estricto del array de noticias para json_schema
	const esquemaDigest = {
		type: 'array',
		items: {
			type: 'object',
			properties: {
				titular: { type: 'string' },
				resumen: { type: 'string' },
				tema: { type: 'string' },
				fuente: { type: 'string' },
			},
			required: ['titular', 'resumen', 'tema', 'fuente'],
			additionalProperties: false,
		},
	};

	for (let intento = 1; intento <= 3; intento++) {
		const respuesta: any = await ai.run(MODELO, {
			messages: [
				{
					role: 'system',
					content:
						'Devuelves exclusivamente un array JSON válido que cumpla el esquema proporcionado. Sin markdown, sin bloques de código, sin texto adicional.',
				},
				{ role: 'user', content: prompt },
			],
			temperature: 0.3,
			max_tokens: 18192,
			response_format: {
				type: 'json_schema',
				json_schema: {
					name: 'DigestNoticias',
					schema: esquemaDigest,
				},
			},
		});

		// Caso 1: la respuesta ya es un array parseado (json_schema puede devolverlo así)
		const yaParseado: any = Array.isArray(respuesta)
			? respuesta
			: respuesta && typeof respuesta === 'object' && Array.isArray(respuesta.response)
				? respuesta.response
				: null;

		if (yaParseado && yaParseado.length > 0 && yaParseado.every(esItemValido)) {
			console.log(`[ia] intento ${intento}: ${yaParseado.length} noticias válidas (respuesta ya parseada)`);
			// dentro de generarDigest, cambia los dos returns:
			return { items: deduplicar(yaParseado as ItemDigest[]), enviados: recortados.length };
		}

		// Caso 2: la respuesta es string o { response: "string" }
		const texto: string = typeof respuesta === 'string' ? respuesta : typeof respuesta?.response === 'string' ? respuesta.response : '';

		if (!texto) {
			console.warn(
				`[ia] intento ${intento}: respuesta sin texto utilizable. Forma recibida: ` + `${JSON.stringify(respuesta).slice(0, 300)}`,
			);
			continue;
		}

		const limpio = extraerJson(texto);
		try {
			const parsed = JSON.parse(limpio);
			if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(esItemValido)) {
				console.log(`[ia] intento ${intento}: ${parsed.length} noticias válidas`);
				return { items: deduplicar(parsed as ItemDigest[]), enviados: recortados.length };
			}
			console.warn(`[ia] intento ${intento}: JSON válido pero no cumple la forma esperada`);
		} catch (e) {
			console.warn(
				`[ia] intento ${intento}: JSON inválido → ${(e as Error).message}. ` + `Texto crudo (primeros 300 chars): ${texto.slice(0, 300)}`,
			);
		}
	}

	throw new Error('No se pudo obtener un JSON válido de la IA tras 3 intentos');
}

function extraerJson(texto: string): string {
	const fence = texto.match(/```(?:json)?\s*([\s\S]*?)```/i);
	const candidato = fence ? fence[1] : texto;
	const match = candidato.match(/\[[\s\S]*\]/);
	return match ? match[0] : candidato;
}

function esItemValido(item: any): boolean {
	if (
		!item ||
		typeof item.titular !== 'string' ||
		item.titular.length === 0 ||
		typeof item.resumen !== 'string' ||
		item.resumen.length === 0 ||
		typeof item.tema !== 'string' ||
		typeof item.fuente !== 'string'
	)
		return false;
	// El resumen debe terminar en puntuación (no truncado)
	if (!/[.!?…]$/.test(item.resumen.trim())) return false;
	// El titular no debe terminar en dos puntos o coma (cortado)
	if (/[,;:]$/.test(item.titular.trim())) return false;
	return true;
}

// src/ia.ts — añadir al final
function deduplicar(items: ItemDigest[]): ItemDigest[] {
	const normalizar = (s: string) =>
		s
			.toLowerCase()
			.replace(/[^a-záéíóúüñ0-9\s]/gi, ' ')
			.split(/\s+/)
			.filter((w) => w.length > 3); // ignora palabras cortas ("de", "la", "el"...)

	const palabras = items.map((it) => new Set(normalizar(it.titular)));
	const descartados = new Set<number>();

	for (let i = 0; i < items.length; i++) {
		if (descartados.has(i)) continue;
		for (let j = i + 1; j < items.length; j++) {
			if (descartados.has(j)) continue;
			const a = palabras[i];
			const b = palabras[j];
			const comunes = [...a].filter((w) => b.has(w)).length;
			const ratio = comunes / Math.min(a.size, b.size);
			if (ratio >= 0.6) {
				// mismo tema: nos quedamos con el de resumen más largo
				const idx = items[i].resumen.length >= items[j].resumen.length ? i : j;
				descartados.add(idx === i ? j : i);
			}
		}
	}
	return items.filter((_, i) => !descartados.has(i));
}
