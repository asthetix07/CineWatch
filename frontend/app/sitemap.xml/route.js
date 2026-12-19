import {absolute} from "../seo";

const pages = ["/", "/mood", "/compare", "/surprise", "/about", "/discover",
  "/discover?category=popular", "/discover?category=top_rated", "/discover?category=gems"];

// Serve the same small static sitemap even for old ?part= requests.
export const dynamic = "force-static";

export function GET() {
  const entries = pages.map(path => `<url><loc>${absolute(path).replaceAll("&","&amp;")}</loc></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>`, {headers:{"Content-Type":"application/xml; charset=utf-8"}});
}
