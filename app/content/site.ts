/**
 * Site identity — single source of truth for the canonical domain and
 * description. Used by the LLM-facing routes (llms.txt, RSS, sitemap), the
 * content-negotiation layer in entry.server, and the HTML head.
 */
export const SITE_URL = "https://lohitaryan.dev";
export const SITE_TITLE = "Lohit Aryan";
export const SITE_DESCRIPTION =
	"Personal site of Lohit Aryan Gopikonda (@nodeicode) — engineer building low-latency trading systems, quant research & backtest infrastructure, and applied-ML pipelines.";

export const RSS_PATH = "/rss.xml";
export const SITEMAP_PATH = "/sitemap.xml";
export const LLMS_PATH = "/llms.txt";
export const LLMS_FULL_PATH = "/llms-full.txt";

/**
 * The origin to use for absolute URLs. Prefer the request's own origin in
 * server loaders (works in preview/alias environments); fall back to the
 * canonical production domain otherwise.
 */
export function siteOrigin(request?: Request): string {
	if (request?.url) {
		try {
			return new URL(request.url).origin;
		} catch {
			// fall through to the canonical origin
		}
	}
	return SITE_URL;
}
