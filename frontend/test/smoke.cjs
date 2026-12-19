/** Run after npm run build. Uses local test servers and no provider keys. */
const {spawn} = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");
const {chromium}=require("playwright");
const root = path.resolve(__dirname,"../..");
const host="http://127.0.0.1:3076";
const api="http://127.0.0.1:8076";
const env={...process.env,API_BASE:api,TMDB_API_KEY:"",OPENROUTER_API_KEY:"",AI_RERANK_ENABLED:"false",NEXT_TELEMETRY_DISABLED:"1"};
async function ready(url) {
  for(let i=0;i<35;i++){
    try {if((await fetch(url,{signal:AbortSignal.timeout(900)})).ok)return;}catch{}
    await new Promise(r=>setTimeout(r,300));
  }
  throw Error("Unable to connect to "+url);
}
async function main(){
  const py=spawn(process.env.CW_PYTHON||"python",["-m","uvicorn","backend.main:app","--port","8076","--no-access-log"],{cwd:root,env,windowsHide:true,stdio:"inherit"});
  const app=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3076"],{cwd:path.join(root,"frontend"),env,windowsHide:true,stdio:"inherit"});
  let browser;
  try {
    await Promise.all([ready(api+"/health"),ready(host+"/manifest.webmanifest")]);
    browser=await chromium.launch({channel:process.env.CW_BROWSER||"chrome",headless:true});
    const page=await browser.newPage({viewport:{width:1440,height:980},serviceWorkers:"block"});
    page.setDefaultTimeout(9000);
    await require("./seo.cjs")({page,host,api});
    const errors=[];
    page.on("pageerror",e=>errors.push([page.url(),e.message]));
    page.on("console",msg=>{
      if(msg.type()==="error"&&!msg.text().startsWith("Failed to load resource"))errors.push([page.url(),msg.text()]);
    });
    let reranks=0;
    await page.route("**/*",route=>{
      const url=route.request().url();
      if(url.includes("/rerank")) reranks++;
      return url.startsWith(host)?route.continue():route.abort();
    });
    const goto=(p)=>page.goto(host+p,{waitUntil:"networkidle"});
    const click=async t=>{
      try {await page.getByRole("button",{name:new RegExp("^"+t+"$","i")}).first().click();}
      catch(e){console.log(await page.locator("body").innerText(),errors);throw e;}
    };
    await goto("/");
    await page.getByText("Quick moods").waitFor();
    const picked=page.locator(".shelf").filter({has:page.getByRole("heading",{name:"Picked for you",exact:true})});
    assert.equal(await picked.count(),0);
    assert.equal(await page.locator('a[href*="/movie/"],a[href*="/movies/"]').count(),0);
    await page.locator(".hero .credit").click();
    await page.waitForURL("**/movie/157336");
    await goto("/");
    const originalShelves=await page.locator(".shelf").count();
    await page.screenshot({path:"test-results/home.png"});
    await page.keyboard.press("Control+k");
    const input=page.getByRole("combobox",{name:"Search movies"});
    assert(await input.evaluate(el=>el===document.activeElement));
    await input.fill("Dune (1984)");
    await page.getByRole("option").first().waitFor();
    assert.equal(page.url(),host+"/");
    await input.press("ArrowDown");await input.press("Enter");
    await page.waitForURL("**/movie/841");
    await page.getByRole("button",{name:/Add to Want to watch/}).first().click();
    await goto("/watchlist");
    await page.getByText("Dune",{exact:true}).waitFor();
    await page.locator(".library button.title").first().click();
    await page.waitForURL("**/movie/841");
    await goto("/");
    await picked.getByText("Based on 1 bookmark",{exact:true}).waitFor();
    assert.equal(await page.locator(".shelf").count(),originalShelves+1);
    assert.equal(await picked.locator('.tile[data-movie="841"]').count(),0);
    await goto("/movie/27205");
    await page.getByRole("button",{name:/Add to Favorites/}).click();
    await page.getByRole("button",{name:/Add to Watched/}).click();
    await goto("/");
    await picked.getByText("Based on 1 favorite and 1 bookmark",{exact:true}).waitFor();
    await page.getByRole("heading",{name:"Because you liked Inception"}).waitFor();
    assert.equal(await page.locator(".shelf").count(),originalShelves+2);
    assert.equal(await picked.locator('.tile[data-movie="27205"],.tile[data-movie="841"]').count(),0);
    const first=await picked.locator(".tile").first().getAttribute("data-movie");
    await picked.getByRole("button",{name:/Add to Want to watch/}).first().click();
    await picked.getByText("Based on 1 favorite and 2 bookmarks",{exact:true}).waitFor();
    assert.equal(await picked.locator('.tile[data-movie="'+first+'"]').count(),0);
    assert.equal(await picked.count(),1);
    await goto("/movie/841");
    await page.getByRole("button",{name:/Add to Hidden/}).click();
    await goto("/");
    await picked.getByText("Based on 1 favorite and 1 bookmark",{exact:true}).waitFor();
    assert.equal(await picked.locator('.tile[data-movie="841"]').count(),0);
    await goto("/mood");
    await click("Stressed");await click("Tired");await click("Continue");
    await click("Comfort Me");await click("Continue");await click("Up To 2 Hours");
    await click("Find my movie");
    await page.locator(".featured").waitFor();
    assert.equal(await page.locator(".tile").count(),11);
    assert.equal(reranks,0);
    await click("Compare with AI");
    await page.getByText(/AI is offline/).waitFor();
    await goto("/compare");
    await page.locator(".columns").waitFor();
    await page.getByRole("combobox",{name:"Reference movie"}).fill("Inception");
    await page.getByRole("option").first().click();
    await page.getByRole("button",{name:/tf-idf/i}).waitFor();
    await goto("/mood?two=1");
    await click("Skip");
    await page.getByRole("button",{name:/make me laugh/i}).first().click();
    await page.getByRole("button",{name:/comfort me/i}).last().click();
    await click("Continue");
    await click("Confirm and find our movies");
    await page.locator(".featured").waitFor();
    await goto("/surprise");
    const pick=await page.locator(".featured h2").innerText();
    await click("Try again");
    await page.waitForFunction(t=>document.querySelector(".featured h2")?.textContent!==t,pick);
    await page.setViewportSize({width:390,height:844});
    for(const p of ["/compare","/","/mood","/watchlist","/recommendations","/movie/841","/about","/discover","/search?q=Dune"]){
      await goto(p);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+p);
      if(p==="/") await page.screenshot({path:"test-results/mobile.png"});
    }
    await goto("/?view=details&id=27205");await page.waitForURL("**/movie/27205");
    await goto("/watchlist");
    page.once("dialog",dialog=>dialog.accept());
    await click("Reset local data");
    await page.getByText(/No movies here/).waitFor();
    await goto("/");
    assert.equal(await picked.count(),0);
    await require("./interactions.cjs")({page,goto,click,host});
    assert.equal(reranks,0);
    await require("./fallback.cjs")(browser,host);
    assert.deepEqual(errors,[]);
    console.log("Cinewatch browser smoke passed");
  } finally {
    await browser?.close();app.kill();py.kill();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
