import {get} from "../api";
import {absolute} from "../seo";

const pageSize = 10000;
const pages = ["/", "/mood", "/compare", "/surprise", "/about", "/discover",
  "/discover?category=popular", "/discover?category=top_rated", "/discover?category=gems"];

function xml(paths, index = false) {
  const root = index ? "sitemapindex" : "urlset";
  const tag = index ? "sitemap" : "url";
  const entries = paths.map(path => {
    const loc = absolute(path).replaceAll("&","&amp;");
    return `<${tag}><loc>${loc}</loc></${tag}>`;
  });
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</${root}>`, {headers:{
    "Content-Type":"application/xml; charset=utf-8",
    "Cache-Control":"public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
  }});
}

// Keep all sitemap files at the site root so they can list any public path.
export async function GET(request) {
  const part = request.nextUrl.searchParams.get("part");
  if (part === "pages") return xml(pages);
  if (part !== null && !/^[1-9]\d{0,4}$/.test(part)) return new Response(null,{status:404});

  const ids = await get("/catalog/movie-ids").catch(()=>null);
  if (!Array.isArray(ids) || !ids.length || !ids.every(id=>Number.isSafeInteger(id) && id>0)) {
    // A temporary outage must not replace a good index with an empty one.
    return new Response(null,{status:503,headers:{"Retry-After":"300","Cache-Control":"no-store"}});
  }
  if (part === null) {
    const parts = Array.from({length:Math.ceil(ids.length/pageSize)}, (_,i)=>"/sitemap.xml?part="+(i+1));
    return xml(["/sitemap.xml?part=pages", ...parts], true);
  }
  const start = (Number(part)-1)*pageSize;
  if (start >= ids.length) return new Response(null,{status:404});
  return xml(ids.slice(start,start+pageSize).map(id=>"/movie/"+id));
}
