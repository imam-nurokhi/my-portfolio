import compro from "../../../generated/compro.json";

// Reached through the fallback rewrite in next.config.ts for unknown pages under
// /portfolio/<site>/: returns that sub-site's own 404 page with a 404 status, so
// search engines do not index soft 404s.
const SITES = compro as Record<string, { notFound: string }>;

export const dynamic = "force-static";
export const generateStaticParams = () => Object.keys(SITES).map((site) => ({ site }));

export async function GET(_: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const html = SITES[site]?.notFound;
  return new Response(html ?? "Not found", {
    status: 404,
    headers: { "Content-Type": html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8" },
  });
}
