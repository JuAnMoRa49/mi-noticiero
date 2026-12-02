// src/feeds.ts
export const FEEDS: Record<'tech' | 'cultura', string[]> = {
	tech: [
		'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
		'https://www.technologyreview.com/topic/artificial-intelligence/feed/',
		'https://techcrunch.com/category/artificial-intelligence/feed/',
		'https://the-decoder.com/feed/',
		'https://www.sciencedaily.com/rss/all.xml',
		'https://techcrunch.com/tag/fintech/feed/',
	],
	cultura: [
		'https://www.vogue.es/feed/rss',
		'http://feeds.weblogssl.com/trendencias',
		'https://graffica.info/feed/',
		'https://www.perroblanco.net/feed/',
		'https://www.elcineenlasombra.com/feed/',
		'https://www.tendenciasdelarte.com/feed/',
		'https://www.nosabesnada.com/noticias/mindfulness/feed/',
	],
};
