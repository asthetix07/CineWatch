import {absolute,preview} from "./seo";

export default function robots() {
  return {
    rules:{userAgent:"*", allow:"/", disallow:"/api/"},
    sitemap:preview ? undefined : absolute("/sitemap.xml"),
  };
}
