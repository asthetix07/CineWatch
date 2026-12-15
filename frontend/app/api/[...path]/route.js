import {get, recommend} from "../../api";

// Best-effort backstop per warm instance. The Vercel firewall is the shared limit.
const buckets = new Map();
function allowRerank(request) {
  const ip = request.headers.get("x-real-ip") || "local";
  const now = Date.now();
  let slot = buckets.get(ip);
  if (!slot || now >= slot.reset) {
    if (buckets.size >= 2048) buckets.delete(buckets.keys().next().value);
    slot = {reset:now+60000, hits:0};
    buckets.set(ip,slot);
  }
  return ++slot.hits <= 5;
}

export async function GET(request, {params}) {
  const path = "/" + (await params).path.join("/");
  if (!/^\/(search\/suggest|moods|movie\/\d+\/providers|movie\/id\/\d+)$/.test(path)) {
    return new Response(null,{status:404});
  }
  try {
    return Response.json(await get(path, Object.fromEntries(request.nextUrl.searchParams)));
  } catch {
    return Response.json({error:"Movie data unavailable"},{status:503});
  }
}

export async function POST(request, {params}) {
  const path = (await params).path;
  if (path.length!==2 || path[0]!=="recommend" || !["personalized","hybrid","compare","surprise","group","rerank"].includes(path[1])) {
    return new Response(null,{status:404});
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:415});
  if (path[1]==="rerank" && !allowRerank(request)) {
    return new Response(null,{status:429,headers:{"Retry-After":"60"}});
  }
  const body = await request.text();
  if (body.length>70000) return new Response(null,{status:413});
  try {
    const response = await recommend(path[1],body);
    return Response.json(response.ok ? await response.json() : {error:"Recommendation request failed"},
      {status:response.status,headers:{"Cache-Control":"private, no-store"}});
  } catch {
    return Response.json({error:"Service unavailable"},{status:503});
  }
}
