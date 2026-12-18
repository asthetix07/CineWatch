const base = (process.env.API_BASE || "").trim().replace(/\/+$/, "") || "http://127.0.0.1:8000";

export async function get(path, params = {}) {
  const ttl = path === "/home" ? (params.category==="trending" ? 900 : 3600) :
    path.endsWith("/providers") ? 43200 : path.includes("search") || path.includes("suggest") ? 300 : 86400;
  const response = await fetch(base + path + "?" + new URLSearchParams(params), {
    next: { revalidate: path==="/health/catalog" ? 0 : ttl }, signal: AbortSignal.timeout(13000),
  });
  if (!response.ok) throw new Error("Movie data is unavailable. Please try again later.", {cause:response.status});
  return response.json();
}

export function recommend(method, body) {
  const headers = {"Content-Type":"application/json"};
  if (method === "rerank") headers["X-Internal-Secret"] = (process.env.INTERNAL_API_SECRET || "").trim();
  return fetch(base + "/recommend/" + method, {
    method:"POST", body, headers, cache:"no-store", signal:AbortSignal.timeout(9000),
  });
}
