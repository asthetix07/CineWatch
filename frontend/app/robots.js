import {absolute,preview} from "./seo";

export default function robots() {
  return {
    rules:[
      {userAgent:["GPTBot","ClaudeBot","GoogleOther"], disallow:"/"},
      {userAgent:"*", allow:"/", disallow:["/api/","/movie/","/movies/","/*?*view=details"]},
    ],
    sitemap:preview ? undefined : absolute("/sitemap.xml"),
  };
}
