import random
import time
import numpy as np
from .catalog import catalog, top
from .taxonomy import CURRENT, GENRES, MOODS, WEIGHTS


def eligibility(c, p, seeds=()):
    f, pref = c.f,p.preferences
    masks = {"watched or hidden movies": ~np.isin(f["id"], [*p.excluded_movie_ids, *seeds, p.reference_tmdb_id or 0])}
    if pref.max_runtime:
        masks["runtime"] = (f["runtime"]>0)&(f["runtime"]<=pref.max_runtime)
    if pref.languages:
        masks["language"] = np.isin(f["original_language"],pref.languages)
    if pref.period:
        lo,hi = {"classic":(0,1999),"2000s":(2000,2009),"2010s":(2010,2019),"2020s":(2020,9999)}[pref.period]
        masks["period"] = (f["year"]>=lo)&(f["year"]<=hi)
    if pref.excluded_genres:
        masks["excluded genres"] = ~f["genre"][:,np.isin(list(GENRES),pref.excluded_genres)].any(axis=1)
    if pref.gems:
        masks["hidden gems"] = (c.novelty>=.4)&(f["vote_count"]>=80)&(c.quality>=.65)
    valid = np.logical_and.reduce(list(masks.values()))
    counts = {key:int(np.logical_and.reduce([v for k,v in masks.items() if k!=key],initial=True).sum()-valid.sum())
              for key in masks if len(masks)>1 and valid.sum()<p.limit}
    return valid,[k for k in sorted(counts,key=counts.get,reverse=True) if counts[k]>0]


def personal_fit(c, taste):
    gs = (c.genre*np.array([taste.get(str(g),0) for g in GENRES])).sum(axis=1)/np.maximum(1,c.genre.sum(axis=1))
    ms = (c.moods*np.array([taste.get(k,0) for k in MOODS])).sum(axis=1)/np.maximum(1,c.moods.sum(axis=1))
    ls = np.array([taste.get(str(k),0) for k in c.f["original_language"]])
    return .5 + .5*(.5*gs+.3*ms+.2*ls)


def signals(c,p):
    ref = c.by_id.get(p.reference_tmdb_id)
    prefs = p.preferences
    def match(keys):
        return c.moods[:,[list(MOODS).index(key) for key in keys]].mean(axis=1)
    mood = match(p.desired_moods)
    if p.current_moods:
        mood = .85*mood+.15*match([CURRENT[k] for k in p.current_moods])
    if prefs.intensity:
        level = {"light":.15,"balanced":.5,"intense":.9}[prefs.intensity]
        mood = .75*mood+.25*(1-abs(c.f["intensity"]-level))
    if p.partner_moods:
        other = match(p.partner_moods)
        mood = 2*mood*other/np.maximum(mood+other,1e-6)
    good = {g for key in p.desired_moods+p.partner_moods for g in MOODS[key][2]}
    genre = c.genre[:,np.isin(list(GENRES),list(good))].mean(axis=1)
    genre = np.minimum(1,genre*len(good)/1.5)
    if ref is not None:
        common = (c.genre*c.genre[ref]).sum(axis=1)
        genre = .5*genre+.5*common/np.maximum(1,c.genre[ref].sum())
    if prefs.company and prefs.company!="alone":
        tags = {"family":[16,10751],"friends":[35,12,28],"partner":[10749,35,18]}[prefs.company]
        genre = .65*genre+.35*c.genre[:,np.isin(list(GENRES),tags)].max(axis=1)
    values = dict(mood=mood,genre=genre,quality=c.quality,novelty=c.novelty)
    if ref is not None:
        raw = c.similarity(ref)
        values["story"] = raw
    if p.taste:
        values["personal"] = personal_fit(c,p.taste)
    base = WEIGHTS["reference" if ref is not None else "solo"]
    weights = {k:p.weights.get(k,base[k]) for k in values}
    if not sum(weights.values()):
        weights = {k:base[k] for k in values}
    total = sum(weights.values())
    weights = {k:v/total for k,v in weights.items()}
    hybrid = sum(v*weights[k] for k,v in values.items())
    return values,hybrid,weights


def reasons(card,p,s):
    result = []
    if s.get("library",0)>0:
        result.append("Shares story details with movies in your library.")
    if p.partner_moods and "mood" in s:
        result.append("Balances both viewers’ mood scores using their harmonic mean.")
    elif s.get("mood",0)>=.5:
        result.append("Fits your mood for " + " and ".join(k.replace("_"," ") for k in p.desired_moods)+".")
    if s.get("story",0)>.04:
        result.append("Shares story terms with your reference movie.")
    if card["genres"]:
        result.append("Features " + " and ".join(g["name"].lower() for g in card["genres"][:2])+".")
    if p.preferences.max_runtime:
        result.append(f"{card['runtime']} minutes fits your time limit.")
    if s.get("personal",0)>.55:
        result.append("Overlaps with preferences on this device.")
    if p.preferences.gems:
        result.append("Strong viewer ratings with less mainstream attention.")
    return result or ["Selected using the available ranking signals."]


def ranked(c,p,values,score,valid,n,diverse=False):
    ix = np.flatnonzero(valid)
    pool = ix[top(score[ix],n*4 if diverse else n)]
    seen, counts, output, reserve = set(),{},[],[]
    for i,card in zip(pool,c.cards(pool)):
        family = card["collection_id"]
        genre = card["genres"][0]["id"] if card["genres"] else 0
        s = {k:round(float(v[i]),4) for k,v in values.items()}
        card.update(signals=s,score=round(float(score[i]),5),reasons=reasons(card,p,s))
        if diverse and ((family and family in seen) or counts.get(genre,0)>=max(3,len(output)//3+1)):
            reserve.append(card)
            continue
        seen.add(family)
        counts[genre] = counts.get(genre,0)+1
        output.append(card)
        if len(output)==n:
            break
    output = (output+reserve)[:n]
    for i,m in enumerate(output,1):
        m["rank"] = i
    return output


def personalized(p):
    c = catalog()
    liked = set(p.liked_movie_ids) & c.by_id.keys()
    saved = (set(p.saved_movie_ids) & c.by_id.keys()) - liked
    valid, relax = eligibility(c, p, liked | saved)
    if p.desired_moods:
        values, score, _ = signals(c, p)
    else:
        values = {"quality": c.quality}
        score = c.quality
        if p.taste:
            values["personal"] = personal_fit(c, p.taste)
            score = .6*score + .4*values["personal"]

    similarity = c.library_similarity(sorted(liked), sorted(saved)) if liked or saved else None
    matched = similarity is not None and bool(np.any(similarity[valid] > 0))
    if matched:
        values["library"] = similarity
        # Temper coincidental word matches on little-rated films using the same
        # 100-vote prior as catalog quality. Keep even unrated films eligible.
        votes = c.f["vote_count"]
        confidence = .35 + .65*votes/(votes+100)
        score = .75*similarity*confidence + .25*score
    cards = ranked(c, p, values, score, valid, p.limit, diverse=True)
    return dict(algorithm="personalized", results=cards, fallback_used=not matched,
                seed_counts={"liked": len(liked), "saved": len(saved)}, relax=relax,
                catalog_version=c.manifest["version"])


def recommend(p, mode="hybrid", shortlist=False):
    start = time.perf_counter()
    c = catalog()
    valid,relax = eligibility(c,p)
    values,score,weights = signals(c,p)
    n = 30 if shortlist or mode=="surprise" else p.limit
    # Diversify a fixed pool so the local list is always a prefix of the
    # exact same shortlist used for AI, surprise picks and the comparison.
    cards = ranked(c,p,values,score,valid,30,True)[:n]
    if mode=="surprise" and cards:
        if p.partner_moods:
            cards = cards[:5]
        cards = random.choices(cards,weights=[max(m["score"],.001)**2 for m in cards])
        cards[0]["rank"] = 1
    result = dict(algorithm=mode,catalog_version=c.manifest["version"],results=cards,
                  fallback_used=False,weights=weights,relax=relax,eligible=int(valid.sum()),
                  reference_available="story" in values)
    if mode=="compare":
        result["rankings"] = {"hybrid":cards, "mood":ranked(c,p,values,values["mood"],valid,n)}
        if "story" in values:
            result["rankings"]["tfidf"] = ranked(c,p,values,values["story"],valid,n)
    result["elapsed_ms"] = round(1000*(time.perf_counter()-start),1)
    return result
