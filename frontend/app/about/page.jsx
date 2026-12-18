import report from "../benchmark.json";
import {get} from "../api";
import {pageMetadata} from "../seo";

export const metadata = pageMetadata("/about", "How Cinewatch Recommends Movies",
  "Learn how Cinewatch matches movies to your mood, compares stories and uses your favorites. Explore the benchmark results and how your data is stored.");

export const dynamic = "force-dynamic";

export default async function About(){
  const catalog=await get("/health/catalog").catch(()=>null);
  return <section className="prose">
    <b>Behind Cinewatch</b><h1>How your picks work</h1>
    {catalog&&<p>Story search covers {catalog.rows.toLocaleString("en-US")} movies. Mood matching covers {catalog.verified.toLocaleString("en-US")} releases with verified IDs and metadata.</p>}
    <p>Cinewatch estimates tone from genres, intensity and words in movie descriptions. For example, comedy and family films get a boost for comfort, while horror and thrillers move down. TF-IDF gives extra weight to distinctive words shared with a mood description or reference film.</p>
    <p>FastAPI filters the catalog before combining story, mood, genres, ratings, novelty and preferences. The Lab lets you change the weights. Compare with AI sends a generic description of your desired movie experience and up to 30 movie descriptions through OpenRouter. <a href="https://openrouter.ai/nvidia/nemotron-3.5-rerank-8b:free">NVIDIA’s free reranker</a> logs requests. Current feelings, viewing history and personal taste scores stay out of that request.</p>
    <p>Picked for you compares movie descriptions with stories from your favorites and bookmarks. Favorites carry more weight. A movie on both lists counts once as a favorite. Hidden movies stay out of the story profile.</p>
    <h2>Privacy and storage</h2>
    <p>Movie lists live in this browser. Cinewatch sends favorite and bookmark IDs, relevant exclusions and aggregate taste scores to its recommendation service. Quiz answers stay in this tab between visits. Reset your data in My movies.</p>
    <h2 id="benchmark">Recommendation benchmark</h2>
    {catalog&&catalog.version!==report.catalog&&<p className="notice">The benchmark below covers an earlier catalog.</p>}
    <p>Catalog {report.catalog} · {report.verified.toLocaleString("en-US")} enriched movies · {report.cases} test scenarios. Warm local comparisons took {report.comparison_ms.p50} ms at the median and {report.comparison_ms.p95} ms at the 95th percentile. These measurements exclude network time.</p>
    {["held_out_mood","held_out_seeded"].map(group=><section key={group}>
      <h3>{group.endsWith("seeded")?"With a reference movie":"Mood only"} · 40 held-out cases</h3>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable benchmark results"><table><thead><tr>{["Method","Filters met","Diversity","Coverage","Overlap with hybrid","P@5","nDCG@10"].map(k=><th scope="col" key={k}>{k}</th>)}</tr></thead>
      <tbody>{Object.entries(report.groups[group]).map(([k,row])=><tr key={k}><th scope="row">{k}</th>
        {["constraints","diversity","coverage","overlap"].map(v=><td key={v}>{(row[v]*100).toFixed(1)}%</td>)}
        <td>{row.precision??"—"}</td><td>{row.ndcg??"—"}</td></tr>)}</tbody></table></div>
    </section>)}
    <p>Coverage measures unique films returned across scenarios. Diversity measures how different the genres are within a list. Relevance metrics require independent human grades. No live AI benchmark has been run.</p>
    <h2>Credits</h2>
    <p><a href="https://www.themoviedb.org/"><strong className="tmdb">TMDB</strong></a></p>
    <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    <p>Streaming availability by <a href="https://www.justwatch.com/">JustWatch</a> via TMDB.</p>
  </section>;
}
