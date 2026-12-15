const assert=require("node:assert/strict");

module.exports=async function fallback(browser,host){
  // Exercise a provider outage after availability is advertised. All titles,
  // signals and rankings come from the real local API. No provider is contacted.
  const page=await browser.newPage({serviceWorkers:"block",viewport:{width:390,height:844}});
  page.setDefaultTimeout(9000);
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  let requests=0;
  await page.route("**/*",async route=>{
    const url=route.request().url();
    if(!url.startsWith(host))return route.abort();
    if(url.endsWith("/recommend/hybrid")){
      const response=await route.fetch();
      return route.fulfill({response,json:{...await response.json(),ai_available:true}});
    }
    if(url.endsWith("/recommend/rerank")){
      requests++;
      await gate;
      return route.fulfill({status:503,json:{error:"Service unavailable"}});
    }
    return route.continue();
  });
  try {
    await page.goto(host+"/recommendations");
    await page.getByText(/NVIDIA logs requests/).waitFor();
    const order=()=>page.locator(".featured a.poster, .ranked a.title").evaluateAll(links=>links.map(link=>link.href));
    const local=await order();
    assert.equal(local.length,12);
    assert.equal(requests,0);
    await page.getByRole("button",{name:"Compare with AI"}).click();
    await page.getByRole("button",{name:"Comparing…"}).waitFor();
    assert.deepEqual(await order(),local);
    release();
    await page.getByText(/AI comparison unavailable/).waitFor();
    assert.equal(requests,1);
    assert.deepEqual(await order(),local);
  } finally {
    release();
    await page.close();
  }
};
