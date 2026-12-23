"use client";
import {Suspense,use,useEffect,useMemo,useState} from "react";
import Link from "next/link";
import Skeleton from "./skeleton";
import {Hero,Shelf,usePersonalized} from "./ui";
import {dailyMovie,dayMs,untilMidnightUTC} from "./daily-movie";
import {available,priorDays,selectShelf,shuffleShelf} from "./home-selection.mjs";
import {profile,read,useLibrary,write} from "./store";

const ids=movies=>movies.map(m=>m.tmdb_id);

function Feed({title,movies,href}) {
  if(!movies)return <p className="notice" role="status">Couldn’t load {title.toLowerCase()}. <a className="accent" href="/">Retry</a> · <Link href="/discover">Browse movies</Link></p>;
  return <Shelf title={title} movies={movies} href={href}/>;
}

function DailyShelves({feeds,viewer,reserved}) {
  const top=use(feeds.top);
  const gems=use(feeds.gems);
  const picks=selectShelf(top,viewer,reserved);
  const hidden=selectShelf(gems,viewer,[...reserved,...ids(picks)]);
  useEffect(()=>{
    if(!viewer.ready)return;
    // Today's record only affects future days, never a refresh of this page.
    write("rotation",{...viewer.history,[viewer.day]:[...ids(picks),...ids(hidden)]});
  },[viewer,picks,hidden]);
  return <>
    <Feed title="Top picks" movies={top&&shuffleShelf(picks,viewer.seed)} href="/discover?category=top_rated"/>
    <Feed title="Hidden gems" movies={gems&&shuffleShelf(hidden,viewer.seed)} href="/discover?category=gems"/>
  </>;
}

function PublicShelves({feeds,viewer,reserved}) {
  const trending=use(feeds.trending);
  const movies=available(trending,viewer.items,reserved).slice(0,18);
  return <>
    <Feed title={trending?.[0]?.source==="catalog"?"Popular movies":"Trending this week"}
      movies={trending&&movies} href="/discover"/>
    <Suspense fallback={<><Skeleton/><Skeleton/></>}>
      <DailyShelves feeds={feeds} viewer={viewer} reserved={[...reserved,...ids(movies)]}/>
    </Suspense>
  </>;
}

export default function HomeShelves({initialTime,feeds}) {
  const {items,ready}=useLibrary();
  const {movies,similar,subtitle,favorite,unavailable,retry}=usePersonalized();
  const [day,setDay]=useState(()=>Math.floor(initialTime/dayMs));
  useEffect(()=>{
    let timer;
    function refresh(){
      clearTimeout(timer);
      const now=Date.now();
      setDay(Math.floor(now/dayMs));
      timer=setTimeout(refresh,untilMidnightUTC(now));
    }
    refresh();
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",refresh);};
  },[]);
  const viewer=useMemo(()=>({
    day,ready,items,seed:initialTime,taste:profile({},items).taste,
    quiz:ready?read("quiz",null,true):null,
    history:ready?priorDays(read("rotation",{}),day):{}
  }),[day,items,ready,initialTime]);
  const movie=dailyMovie(day*dayMs);
  const picked=available(movies,items,[movie.id]);
  const reserved=[movie.id,...ids(picked)];
  const related=available(favorite?similar:[],items,reserved);
  return <>
    <Hero movie={movie}/>
    {unavailable&&<p className="notice" role="status">Couldn’t refresh your picks. <button className="accent" onClick={retry}>Retry</button></p>}
    <Shelf title="Picked for you" movies={shuffleShelf(picked,viewer.seed)} subtitle={subtitle}/>
    {favorite&&<Shelf title={"Because you liked "+favorite.title} movies={shuffleShelf(related,viewer.seed)}/>}
    <Suspense fallback={<><Skeleton/><Skeleton/><Skeleton/></>}>
      <PublicShelves feeds={feeds} viewer={viewer} reserved={[...reserved,...ids(related)]}/>
    </Suspense>
  </>;
}
