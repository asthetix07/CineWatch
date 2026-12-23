import os
import re
from datetime import date

import httpx
import numpy as np
from fastapi import HTTPException

from ..catalog import catalog, image, optional_catalog, top
from ..taxonomy import GENRES


def split_query(query,year=None):
    query = query.strip()
    match = re.fullmatch(r"(.+?)\s+\(?((?:18|19|20)\d\d)\)?",query)
    if match and not year:
        return match[1].strip(),int(match[2])
    return query,year


def card(m):
    return dict(tmdb_id=m["id"],title=m.get("title") or "",original_title=m.get("original_title"),
        original_language=m.get("original_language"),release_date=m.get("release_date"),
        vote_average=m.get("vote_average"), vote_count=m.get("vote_count"),runtime=m.get("runtime"),
        poster_url=image(m.get("poster_path")),backdrop_url=image(m.get("backdrop_path"),"w1280"),
        genres=m.get("genres") or [dict(id=g,name=GENRES[g]) for g in m.get("genre_ids",[]) if g in GENRES])


def merge(cards):
    c = optional_catalog()
    if not c:
        return cards
    local = {m["tmdb_id"]:m for m in c.cards([c.by_id[m["tmdb_id"]] for m in cards if m["tmdb_id"] in c.by_id])}
    return [local.get(m["tmdb_id"],m) for m in cards]


class TMDB:
    def __init__(self,client):
        self.client = client

    async def get(self,path,**params):
        token = (os.getenv("TMDB_READ_TOKEN") or "").strip()
        key = (os.getenv("TMDB_API_KEY") or "").strip()
        if token:
            headers = {"Authorization": f"Bearer {token}"}
        elif key:
            headers = {}
            params["api_key"] = key
        else:
            raise HTTPException(503,"Live movie data unavailable")
        try:
            response = await self.client.get("https://api.themoviedb.org/3/"+path,
                params=dict(params,language="en-US"),headers=headers)
            if response.status_code == 404 and re.fullmatch(r"movie/\d+", path):
                raise HTTPException(404, "Movie not found")
            response.raise_for_status()
            return response.json()
        except (httpx.HTTPError,ValueError) as e:
            raise HTTPException(502,"TMDB is temporarily unavailable") from e

    async def search(self,query,page=1,year=None,local_only=False):
        q,year = split_query(query,year)
        if not q:
            return {"results":[],"cards":[]}
        try:
            if local_only:
                raise HTTPException(503)
            params = {"primary_release_year":year} if year else {}
            data = await self.get("search/movie",query=q,page=page,include_adult="false",**params)
            data["cards"] = merge([card(m) for m in data["results"] if not m.get("adult")])
            return data
        except HTTPException:
            c = optional_catalog()
            if not c:
                raise
            cards = c.search(q,year) if page==1 else []
            return dict(results=[dict(m,id=m["tmdb_id"],poster_path=(m["poster_url"] or "").replace("https://image.tmdb.org/t/p/w500","")) for m in cards],
                        cards=cards,offline=True,page=page,total_pages=1)

    async def details(self,mid):
        c = optional_catalog()
        local = c.cards([c.by_id[mid]], True)[0] if c and mid in c.by_id else None
        try:
            m = await self.get(f"movie/{mid}",append_to_response="credits,videos")
            crew = m.get("credits",{}).get("crew",[])
            cast = m.get("credits",{}).get("cast",[])
            videos = m.get("videos",{}).get("results",[])
            trailer = next((v["key"] for v in videos if v.get("site")=="YouTube" and
                           v.get("type")=="Trailer" and re.fullmatch(r"[\w-]+",v.get("key",""))),None)
            return dict(card(m),overview=m.get("overview"),tagline=m.get("tagline"),
                   indexed=bool(local),moods=local["moods"] if local else [],
                   cast=[a["name"] for a in cast[:6]],director=next((a["name"] for a in crew if a["job"]=="Director"),None),
                   trailer="https://www.youtube.com/watch?v="+trailer if trailer else None)
        except HTTPException:
            if local:
                return dict(local,offline=True)
            raise

    async def candidates(self,category):
        """Public inputs for homepage rotation. No viewer data is cached here."""
        if category=="gems":
            movies = await self.feed("gems",400,1,None,None,None)
        elif category=="top_rated":
            # Keep live top-rated titles without fetching many pages from TMDB.
            movies = await self.feed("top_rated",20,1,None,None,None)
            c = optional_catalog()
            if c:
                movies += c.cards(top(c.quality,150))
            unique = {}
            for m in movies:
                unique.setdefault(m["tmdb_id"],m)
            movies = list(unique.values())[:150]
        else:
            raise HTTPException(400,"Invalid candidate category")
        # Only send fields used for selection, rendering or saving a movie.
        fields = ("tmdb_id","title","release_date","original_language","runtime",
                  "vote_average","poster_url","genres","moods","collection_id")
        return [{k:m[k] for k in fields if k in m} for m in movies]

    async def feed(self,category,limit,page,region,genre,language):
        if category not in {"popular","top_rated","now_playing","upcoming","trending","gems"}:
            raise HTTPException(400,"Invalid category")
        try:
            params = {"page":page}
            if region:
                params["region"] = region
            if category=="gems" or genre or language:
                raise HTTPException(503)
            path = "trending/movie/week" if category=="trending" else "movie/"+category
            data = await self.get(path,**params)
            return merge([card(m) for m in data["results"] if not m.get("adult")][:limit])
        except HTTPException:
            if category in ("upcoming","now_playing") and not (genre or language):
                raise
            c = catalog()
            scores = c.quality.copy() if category in ("top_rated","gems") else c.f["popularity"].copy()
            if category=="gems":
                # Keep the shelf and its View all page on the same discovery rules.
                votes = c.f["vote_count"]
                scores = .8*c.quality + .2*c.novelty
                scores[(c.novelty<.32)|(votes<80)|(votes>1500)|(c.quality<.65)] = -1
            if genre:
                if genre not in GENRES:
                    raise HTTPException(400,"Unknown genre")
                scores[~c.f["genre"][:,list(GENRES).index(genre)]] = -1
            if language:
                scores[c.f["original_language"]!=language] = -1
            ix = top(scores,limit*page)[(page-1)*limit:]
            return [dict(m,source="catalog") for m in c.cards(ix[scores[ix]>=0])]

    async def related(self,movie,n,limit):
        mid = movie["tmdb_id"]
        c = optional_catalog()
        story,similar,genre = [],[],[]
        if c and mid in c.by_id:
            i = c.by_id[mid]
            scores = c.similarity(i)
            scores[i] = -1
            ix = top(scores,n)
            story = [dict(title=m["title"],score=float(scores[j]),tmdb=m)
                     for m,j in zip(c.cards(ix),ix) if scores[j]>0]
            distances = np.square(c.moods-c.moods[i]).sum(axis=1)
            distances[i] = np.inf
            similar = c.cards(top(-distances,limit))
        tags = [g["id"] for g in movie["genres"]]
        if tags:
            try:
                data = await self.get("discover/movie",with_genres="|".join(map(str,tags)),
                    include_adult="false",**{"primary_release_date.lte":date.today().isoformat()})
                genre = merge([card(m) for m in data["results"] if m["id"]!=mid and not m.get("adult")][:limit])
            except HTTPException:
                if c:
                    matches = c.genre[:,np.isin(list(GENRES),tags)].sum(axis=1)
                    matches[c.f["id"]==mid] = 0
                    ix = top(matches+c.quality,limit)
                    genre = c.cards(ix[matches[ix]>0])
        return dict(tfidf_recommendations=story,genre_recommendations=genre,mood_recommendations=similar)
