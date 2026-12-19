const assert=require("node:assert/strict");

module.exports=async function interactions({page,goto,click,host}){
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:320,height:680});
  await goto("/");
  await page.locator(".hero .art").waitFor({state:"detached"});
  assert(await page.locator(".missing").count()>0);
  assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
  assert(await page.getByRole("link",{name:"My movies"}).isVisible());
  await click("Search movies");
  const box=page.getByRole("combobox",{name:"Search movies"});
  assert((await box.boundingBox()).width>180);
  await box.fill("Dune");
  await page.getByRole("option").first().waitFor();
  await box.press("ArrowUp");
  assert(await box.getAttribute("aria-activedescendant"));
  await box.press("Escape");
  assert(!await box.isVisible());
  await page.keyboard.press("Control+k");
  await box.fill("Interstellar");
  await box.press("Enter");
  await page.waitForURL("**/search?q=Interstellar");
  await click("Search movies");
  await box.press("ArrowDown");
  assert(await box.getAttribute("aria-activedescendant"));
  await box.press("Escape");

  await goto("/mood");
  await click("Skip");
  await click("Comfort me");
  await click("Continue");
  const languages=page.getByRole("combobox",{name:"Search languages"});
  await languages.click();
  const codes=(await (await page.request.get(host+"/api/moods")).json()).languages;
  assert.equal(await page.locator(".languages").getByRole("option").count(),codes.length);
  await languages.fill("no-such-language");
  await page.getByText(/No languages found/).waitFor();
  await languages.fill("English");
  await languages.press("Enter");
  await languages.press("Escape");
  await page.getByRole("button",{name:"Remove English"}).waitFor();
  await click("Clear selection");
  await languages.click();
  for(let i=0;i<20;i++){
    await languages.press("Enter");
    await languages.press("ArrowDown");
  }
  assert.equal(await page.locator(".languages [role=option][aria-selected=true]").count(),20);
  assert(await page.locator(".languages").getByRole("option").nth(20).isDisabled());
  await languages.press("Escape");
  await click("Clear selection");
  await languages.fill("English");
  await languages.press("Enter");
  await languages.press("Escape");
  await click("Find my movie");
  await page.locator(".featured").waitFor();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage["cw.quiz"]).preferences.languages),["en"]);
  await page.locator(".featured summary").click();
  assert(await page.locator(".featured .why[open]").isVisible());

  await goto("/compare");
  await page.locator(".switch button").last().click();
  assert(await page.locator(".order[data-method=mood]").isVisible());
  await page.locator(".switch button").first().click();
  assert(await page.locator(".order[data-method=hybrid]").isVisible());
  await page.locator(".weights summary").click();
  await page.getByRole("slider").first().press("ArrowRight");
  await click("Reset weights");
  await page.locator(".methods .primary:enabled").click();
  await page.getByText(/AI is offline/).waitFor();
  assert(await page.locator(".position").count()>0);

  await goto("/discover?category=popular");
  await page.getByLabel("Genre",{exact:true}).selectOption("28");
  await page.getByLabel("Original language",{exact:true}).selectOption("en");
  await click("Filter local catalog");
  await page.waitForURL("**/discover?*genre=28*language=en*");
  await page.locator(".tile").first().waitFor();
  await page.getByRole("link",{name:"Next",exact:true}).click();
  await page.waitForURL("**/discover?*page=2*genre=28*language=en*");
  await goto("/movie/841");
  await page.getByRole("button",{name:/Add to Want to watch/}).first().click();
  await goto("/watchlist");
  await page.getByRole("checkbox",{name:"Share Dune"}).first().check();
  assert(await page.getByRole("button",{name:/Share selection/}).isEnabled());
  const exported=await page.getByText("Export JSON").getAttribute("href");
  await page.getByRole("button",{name:/Remove from Want to watch/}).click();
  await page.getByText(/No movies here/).waitFor();
  await page.locator("input[type=file]").setInputFiles({name:"cinewatch.json",mimeType:"application/json",
    buffer:Buffer.from(decodeURIComponent(exported.split(",")[1]))});
  await page.getByText("Library imported.").waitFor();
  await page.getByText("Dune",{exact:true}).waitFor();
  await page.setViewportSize({width:1280,height:800});
  await goto("/");
  const shelf=page.locator(".shelf").first();
  const posters=shelf.locator(".poster > button");
  await posters.first().focus();
  await page.keyboard.press("ArrowRight");
  assert(await posters.nth(1).evaluate(el=>el===document.activeElement));
  assert(await shelf.locator(".round").first().isDisabled());
  await shelf.locator(".round").last().click();
  assert(await shelf.locator(".rail").evaluate(el=>el.scrollLeft>0));
  const id=await shelf.locator(".tile").first().getAttribute("data-movie");
  await posters.first().click();
  await page.waitForURL("**/movie/"+id);
  assert.equal(await page.locator('a[href*="/movie/"]').count(),0);
  if(process.env.CW_VIEWPORTS)await viewports(page,goto);
};

async function viewports(page,goto){
  const widths=[320,360,375,390,412,430,499,500,501,719,720,721,768,820,939,940,941,1024,1149,1150,1151,1280,1440,1920];
  const paths=["/","/mood","/mood?two=1","/recommendations","/compare","/movie/157336","/watchlist","/watchlist?ids=841,27205","/about","/discover","/search?q=Dune","/surprise"];
  const failures=[];
  async function check(path){
    for(const width of widths){
      await page.setViewportSize({width,height:width===820?390:width===719?360:844});
      const issues=await page.evaluate(()=>{
        const problems=[];
        if(document.documentElement.scrollWidth>innerWidth+1)problems.push("page overflow");
        for(const el of document.querySelectorAll(".bar,nav,.saved,.hero .row,.copy,.panel,.position,.actions,.tile,.controls,.question,.searchbox")){
          if(el.clientWidth&&el.scrollWidth>el.clientWidth+2)problems.push(el.className+" "+el.scrollWidth+"/"+el.clientWidth);
        }
        return problems;
      });
      if(issues.length)failures.push([path,width,...new Set(issues)]);
    }
  }
  for(const path of paths){
    await goto(path);
    await check(path);
    if(path.startsWith("/mood")){
      await page.getByText("Skip",{exact:true}).click();
      await page.getByRole("button",{name:/comfort me/i}).first().click();
      if(path.includes("two"))await page.getByRole("button",{name:/make me laugh/i}).last().click();
      await check(path+" step 2");
      await page.getByText("Continue",{exact:true}).click();
      await page.locator(".extra summary").click();
      await check(path+" step 3");
    }
  }
  assert.deepEqual(failures,[],JSON.stringify(failures));
  console.log("16 screen states passed at "+widths.length+" widths including landscape.");
}
