import { PassThrough } from "node:stream";

import type { AppLoadContext, EntryContext } from "react-router";
import { createReadableStreamFromReadable } from "@react-router/node";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToPipeableStream } from "react-dom/server";

import {
	htmlToMdPath,
	markdownForHtmlPath,
	mdToHtmlPath,
	type MarkdownSource,
} from "./content/markdown-sources";
import { siteOrigin } from "./content/site";

const ABORT_DELAY = 5_000;

/** One accepted media-range from an `Accept` header, with its q-value. */
type AcceptEntry = { type: string; q: number };

function parseAccept(header: string | null): AcceptEntry[] {
	if (!header || !header.trim()) return [{ type: "*/*", q: 1 }];
	return header
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean)
		.map((item) => {
			const [type, ...params] = item.split(";").map((p) => p.trim());
			let q = 1;
			for (const p of params) {
				const idx = p.indexOf("=");
				if (idx < 0 || p.slice(0, idx).trim().toLowerCase() !== "q") continue;
				const n = Number(p.slice(idx + 1).trim());
				if (Number.isFinite(n)) q = n;
			}
			return { type: type.toLowerCase(), q };
		});
}

/**
 * Quality value for a candidate media type: exact match beats a type
 * wildcard (text/slash-asterisk), which beats the global wildcard
 * (asterisk-slash-asterisk). Mirrors the RFC 9110 negotiation rules
 * (see acceptmarkdown.com).
 */
function qualityFor(entries: AcceptEntry[], candidate: string): number {
	const [primary] = candidate.split("/");
	let bestSpec = -1;
	let bestQ = 0;
	for (const { type, q } of entries) {
		const spec =
			type === candidate ? 3 : type === `${primary}/*` ? 2 : type === "*/*" ? 1 : -1;
		if (spec < 0) continue;
		if (spec > bestSpec || (spec === bestSpec && q > bestQ)) {
			bestSpec = spec;
			bestQ = q;
		}
	}
	return bestQ;
}

function hasExplicitType(entries: AcceptEntry[], candidate: string): boolean {
	return entries.some((e) => e.type === candidate && e.q > 0);
}

/** Serve a markdown twin with the alternate/canonical link headers. */
function markdownResponse(source: MarkdownSource, origin: string, htmlPath: string, status = 200): Response {
	const htmlUrl = `${origin}${htmlPath}`;
	const mdUrl = `${origin}${htmlToMdPath(htmlPath)}`;
	return new Response(source.markdown, {
		status,
		headers: {
			"Content-Type": "text/markdown; charset=utf-8",
			// Negative cache renegotiates per client, so HTML and markdown
			// representations never get served to the wrong reader.
			Vary: "Accept",
			// The markdown copy links back to the HTML page as alternate and
			// canonical, so search engines index the page, not its twin.
			Link: `<${htmlUrl}>; rel="alternate"; type="text/html", <${htmlUrl}>; rel="canonical"`,
			"Cache-Control": "public, max-age=3600",
		},
	});
}

/**
 * The LLM/agent-friendly entrance to the app (see evilmartians.com chronicle
 * "How to make your website visible to LLMs"):
 *   1. `.md` URLs are served their clean markdown twin;
 *   2. clients that request `Accept: text/markdown` get markdown on the same
 *      URL as a browser (q-value-aware content negotiation);
 *   3. HTML pages that have a twin advertise it with `Link` + `Vary`.
 */
export default function handleRequest(
	request: Request,
	responseStatusCode: number,
	responseHeaders: Headers,
	routerContext: EntryContext,
	_loadContext: AppLoadContext,
) {
	const url = new URL(request.url);
	const pathname = url.pathname;
	const accept = request.headers.get("accept");
	const origin = siteOrigin(request);
	const mdHeaders = { "Content-Type": "text/markdown; charset=utf-8" };

	// 1. Explicit `.md` URLs (llmstxt.org convention: twin at URL + ".md").
	if (pathname.endsWith(".md")) {
		const htmlPath = mdToHtmlPath(pathname);
		const source = markdownForHtmlPath(htmlPath);
		if (source) return Promise.resolve(markdownResponse(source, origin, htmlPath));
		return Promise.resolve(new Response("# Not found\n", { status: 404, headers: mdHeaders }));
	}

	// 2. Content negotiation on pages that have a markdown twin.
	const twin = markdownForHtmlPath(pathname);
	if (twin) {
		const entries = parseAccept(accept);
		const mdQ = qualityFor(entries, "text/markdown");
		const htmlQ = qualityFor(entries, "text/html");
		if (mdQ === 0 && htmlQ === 0) {
			return Promise.resolve(
				new Response("Not Acceptable", {
					status: 406,
					headers: { "Content-Type": "text/plain; charset=utf-8", Vary: "Accept" },
				}),
			);
		}
		if (hasExplicitType(entries, "text/markdown") && mdQ >= htmlQ) {
			return Promise.resolve(markdownResponse(twin, origin, pathname));
		}
		// HTML reader — advertise the twin, then render normally.
		responseHeaders.set("Vary", "Accept");
		responseHeaders.set(
			"Link",
			`<${origin}${htmlToMdPath(pathname)}>; rel="alternate"; type="text/markdown"`,
		);
	}

	return new Promise((resolve, reject) => {
		let shellRendered = false;
		const userAgent = request.headers.get("user-agent");

		const finish = () => {
			if (shellRendered) return;
			shellRendered = true;
			const body = new PassThrough();
			const stream = createReadableStreamFromReadable(body);
			responseHeaders.set("Content-Type", "text/html");
			resolve(
				new Response(stream, {
					headers: responseHeaders,
					status: responseStatusCode,
				}),
			);
			pipe(body);
		};

		// Ensure requests from bots and SPA Mode renders the full HTML shell.
		const readyOption =
			userAgent && isbot(userAgent) ? ("onAllReady" as const) : ("onShellReady" as const);

		const { pipe, abort } = renderToPipeableStream(
			<ServerRouter context={routerContext} url={request.url} />,
			{
				[readyOption]: finish,
				onShellError(error: unknown) {
					reject(error);
				},
				onError(error: unknown) {
					responseStatusCode = 500;
					// Log streaming rendering errors — the shell is already out.
					console.error(error);
				},
			},
		);

		setTimeout(abort, ABORT_DELAY);
	});
}
