const origin = new URL(process.env.SITE_URL?.trim() || "https://cinewatch.doodle-ai.me");
if (!["https:", "http:"].includes(origin.protocol) || origin.username || origin.password ||
    origin.pathname !== "/" || origin.search || origin.hash) {
  throw new Error("SITE_URL must be the public frontend origin, including https:// and no path.");
}

export const siteUrl = origin.origin;
export const preview = process.env.VERCEL_ENV === "preview";
export const absolute = path => new URL(path, siteUrl).href;

export function pageMetadata(path, heading, description, {index = true, image, type = "website"} = {}) {
  const title = heading + " | Cinewatch";
  const url = absolute(path);
  const social = {title, description, images:[image || {
    url:absolute("/opengraph-image"), width:1200, height:630, alt:"Cinewatch — Find a movie for your mood",
  }]};
  return {
    title, description,
    alternates:{canonical:url},
    robots:{index:index && !preview, follow:true, "max-image-preview":"large"},
    openGraph:{...social, type, siteName:"Cinewatch", url},
    twitter:{...social, card:"summary_large_image"},
  };
}
