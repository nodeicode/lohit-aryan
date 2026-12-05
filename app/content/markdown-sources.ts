import indexMd from "./pages/index.md?raw";
// Local-only sources (uncommitted): whitepapers index twin and the per-paper
// markdown files. Re-enable them when the whitepaper content commit lands:
//   import whitepapersIndexMd from "./pages/whitepapers.md?raw";
//   import driftMd from "./whitepapers/backtest-live-drift.md?raw";
//   import latencyMd from "./whitepapers/the-latency-budget.md?raw";
//   import specDrivenMd from "./whitepapers/spec-driven-verification.md?raw";
//   import whyQuantMd from "./whitepapers/why-quantitative-investing.md?raw";

/**
 * Canonical markdown twins, keyed by HTML path.
 *
 * This is the machine-readable ("clean markdown") face of the site. Every
 * entry here is served three ways:
 *   - as a `.md` URL  (`/whitepapers/backtest-live-drift.md`)
 *   - via `Accept: text/markdown` content negotiation on the same URL
 *   - embedded verbatim in `/llms.txt`, `/llms-full.txt` and `/rss.xml`
 *
 * The HTML pages are the "alive" face; markdown is generated from the same
 * source files, so the two never drift.
 */
export type MarkdownSource = {
	title: string;
	tagline?: string;
	markdown: string;
};

type MarkdownSources = Record<string, MarkdownSource>;

export const MARKDOWN_SOURCES: MarkdownSources = {
	"/": {
		title: "Lohit Aryan — home",
		tagline: "Personal site and /now of Lohit Aryan Gopikonda (@nodeicode).",
		markdown: indexMd,
	},
	// Local-only entries (whitepapers index + paper twins) go here when the
	// whitepaper content commit lands.
};

/** Map an HTML path to its markdown twin URL. `/` is conventionally `/index.md`. */
export function htmlToMdPath(pathname: string): string {
	return pathname === "/" ? "/index.md" : `${pathname}.md`;
}

/** Map a `.md` URL back to its HTML path. */
export function mdToHtmlPath(pathname: string): string {
	return pathname === "/index.md" ? "/" : pathname.replace(/\.md$/, "");
}

/** Look up the markdown source for an HTML path (trailing slashes tolerated). */
export function markdownForHtmlPath(pathname: string): MarkdownSource | undefined {
	const key = pathname.replace(/\/+$/, "") || "/";
	return MARKDOWN_SOURCES[key];
}