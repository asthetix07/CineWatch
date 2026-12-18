const assert = require("node:assert/strict");

module.exports = async function seo({page,host,api}) {
  const robots = await (await fetch(host+"/robots.txt")).text();
  assert.match(robots,/Disallow: \/api\//);
  const index = new URL(robots.match(/Sitemap: (\S+)/)[1]);
  assert.equal(index.pathname,"/sitemap.xml");
  const site = index.origin;

  async function sitemap(path, root) {
    const response = await fetch(host+path);
    assert.equal(response.status,200,path);
    assert.match(response.headers.get("content-type"),/xml/);
    const result = await page.evaluate(xml=>{
      const doc = new DOMParser().parseFromString(xml,"application/xml");
      return {root:doc.documentElement.localName,urls:[...doc.querySelectorAll("loc")].map(n=>n.textContent)};
    },await response.text());
    assert.equal(result.root,root);
    assert(result.urls.length>0 && result.urls.length<=50000);
    return result.urls.map(url=>{
      assert.equal(new URL(url).origin,site);
      return url.slice(site.length);
    });
  }

  const urls = new Set();
  for (const path of await sitemap(index.pathname,"sitemapindex")) {
    for (const url of await sitemap(path,"urlset")) {
      assert(!urls.has(url),"Duplicate sitemap URL "+url);
      urls.add(url);
    }
  }
  const ids = await (await fetch(api+"/catalog/movie-ids")).json();
  for (const id of ids) assert(urls.delete("/movie/"+id),"Missing movie "+id);
  assert(urls.has("/") && urls.has("/mood") && urls.has("/discover"));
  assert.equal((await fetch(host+"/sitemap.xml?part=0")).status,404);

  // Parse the server response without executing the app's client scripts.
  async function metadata(path) {
    const response = await fetch(host+path,{headers:{"User-Agent":"Bingbot"}});
    return page.evaluate(html=>{
      const doc=new DOMParser().parseFromString(html,"text/html");
      const meta=key=>doc.head.querySelector(`[name="${key}"],[property="${key}"]`)?.content;
      return {
        canonical:[...doc.head.querySelectorAll('link[rel="canonical"]')].map(n=>n.href),
        robots:meta("robots"),title:doc.title,description:meta("description"),heading:doc.querySelector("h1")?.textContent,
        url:meta("og:url"),image:meta("og:image"),card:meta("twitter:image"),
        schema:JSON.parse(doc.querySelector('script[type="application/ld+json"]')?.textContent||"null"),
      };
    },await response.text());
  }
  const titles = new Set();
  for (const path of [...urls,"/movie/841","/movie/438631","/discover?category=gems&page=2"]) {
    const m = await metadata(path);
    assert.deepEqual(m.canonical,[site+path],path);
    assert.equal(new URL(m.url).href,site+path);
    assert.match(m.robots,/^index, follow/);
    assert(m.title && m.description && m.heading && m.image && m.image===m.card,path);
    assert(!titles.has(m.title),m.title);
    titles.add(m.title);
    if (path==="/") assert.equal(m.schema["@type"],"WebSite");
    if (path.startsWith("/movie/")) {
      assert.equal(m.schema["@type"],"Movie");
      assert.equal(m.schema.url,m.url);
      assert.match(m.title,/Dune \((1984|2021)\)/);
    }
  }
  assert.deepEqual((await metadata("/discover?category=trending&page=1&utm_source=test")).canonical,[site+"/discover"]);
  for (const path of ["/watchlist?ids=841","/search?q=Dune","/recommendations","/discover?genre=28","/movie/invalid","/movie/999999999"]) {
    assert.match((await metadata(path)).robots,/noindex/,path);
  }
  console.log("SEO checks passed for",ids.length,"movies and",urls.size,"public pages");
};
