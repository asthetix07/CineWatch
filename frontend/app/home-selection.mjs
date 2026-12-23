const shelfSize=18;
const historyDays=3;

// Each row reserves its visible IDs before the next row makes its choices.
export function available(movies,items,reserved) {
  const seen=new Set(reserved);
  return (movies||[]).filter(movie=>{
    const id=movie?.tmdb_id;
    if(!id||seen.has(id)||items[id]?.watched||items[id]?.hidden)return false;
    seen.add(id);
    return true;
  });
}

export function priorDays(history,day) {
  return Object.fromEntries(Object.entries(history||{}).filter(([date,ids])=>
    Number.isInteger(+date)&&+date<day&&+date>=day-historyDays&&Array.isArray(ids)));
}

// Each film gets a stable value for a given seed, independent of the other cards.
function draw(seed,id) {
  let x=Math.imul(seed,0x9e3779b1)^id;
  x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}

// Use the page's server timestamp for display order. Daily selection uses the UTC day.
export function shuffleShelf(movies,seed) {
  return [...movies].sort((a,b)=>draw(seed,a.tmdb_id)-draw(seed,b.tmdb_id));
}

function affinity(movie,taste,quiz) {
  const genres=(movie.genres||[]).map(g=>g.id);
  const moods=movie.moods||[];
  const mean=keys=>keys.reduce((sum,key)=>sum+(taste[key]||0),0)/Math.max(1,keys.length);
  const wanted=[...(quiz?.desired_moods||[]),...(quiz?.partner_moods||[])];
  const prefs=quiz?.preferences;
  const language=movie.original_language;
  let score=.5*mean(genres)+.3*mean(moods)+.2*(taste[language]||0);
  if(wanted.some(k=>moods.includes(k)))score+=.25;
  if(prefs?.languages?.includes(language))score+=.25;
  if(prefs?.excluded_genres?.some(id=>genres.includes(id)))score-=.5;
  if(prefs?.max_runtime&&movie.runtime>prefs.max_runtime)score-=.2;
  return score;
}

export function selectShelf(pool,{day,items,taste,quiz,history},reserved) {
  const lastSeen=new Map();
  for(const [date,ids] of Object.entries(history)){
    for(const id of ids)lastSeen.set(id,Math.max(+date,lastSeen.get(id)??-Infinity));
  }
  const candidates=available(pool,items,reserved);
  const ranked=candidates.map((movie,index)=>{
    // Pool order already reflects quality and, for gems, obscurity.
    const quality=1-index/candidates.length;
    const score=.35*quality+.6*affinity(movie,taste,quiz)+.55*draw(day,movie.tmdb_id);
    return {movie,score,genre:movie.genres?.[0]?.id,seen:lastSeen.get(movie.tmdb_id)??-Infinity};
  });
  const result=[],counts=new Map(),collections=new Set();
  // Prefer fresh titles, then backfill from the oldest day if the pool is sparse.
  while(result.length<shelfSize&&ranked.length){
    let best=0,bestScore=-Infinity;
    for(const [i,c] of ranked.entries()){
      const score=c.score-.16*(counts.get(c.genre)||0)-(collections.has(c.movie.collection_id)?1:0);
      if(c.seen<ranked[best].seen||(c.seen===ranked[best].seen&&score>bestScore)){
        best=i;
        bestScore=score;
      }
    }
    const [{movie,genre}]=ranked.splice(best,1);
    if(genre)counts.set(genre,(counts.get(genre)||0)+1);
    if(movie.collection_id)collections.add(movie.collection_id);
    result.push(movie);
  }
  return result;
}
