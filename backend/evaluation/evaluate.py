"""Run offline. Write the blind grading pool and publish measured metrics only."""
import csv
import json
from itertools import combinations
from pathlib import Path
from time import perf_counter

import numpy as np

from backend.cinewatch.catalog import catalog
from backend.cinewatch.models import Profile
from backend.cinewatch.ranking import recommend
from backend.cinewatch.taxonomy import MOODS, CURRENT, WEIGHTS

BASE = Path(__file__).parent
OUTPUT = BASE.parents[1]/"frontend/app/benchmark.json"


def scenarios():
    # Five reference-free and five seeded cases per desired experience.
    refs = [27205,438631,841,157336,862,13,155,550,680,603]
    variants = [{},{"max_runtime":90},{"languages":["hi"]},{"excluded_genres":[27],"company":"family"},
                {"period":"classic"},{"max_runtime":150},{"languages":["en"],"intensity":"balanced"},
                {"period":"2010s"},{"company":"friends","excluded_genres":[80]},
                {"max_runtime":120,"intensity":"light"}]
    for i,k in enumerate(MOODS):
        for j,prefs in enumerate(variants):
            yield {"case":f"{k}-{j}", "split":"tune" if j in (0,5) else "held_out",
                   "profile":dict(current_moods=[list(CURRENT)[(i+j)%10]], desired_moods=[k],
                                  reference_tmdb_id=refs[(j+i)%10] if j>=5 else None,preferences=prefs)}


def diversity(movies):
    def tags(m):
        return {g["id"] for g in m["genres"]}
    pairs = [(tags(a),tags(b)) for a,b in combinations(movies,2)]
    return np.mean([1-len(a&b)/max(1,len(a|b)) for a,b in pairs]) if pairs else 0.


def dcg(grades):
    return sum((2**g-1)/np.log2(i+2) for i,g in enumerate(grades[:10]))


def valid(m,p):
    f = p.preferences
    y = int(m["release_date"][:4])
    return (m["tmdb_id"]!=p.reference_tmdb_id and
            (not f.max_runtime or 0<m["runtime"]<=f.max_runtime) and
            (not f.languages or m["original_language"] in f.languages) and
            not set(f.excluded_genres).intersection(g["id"] for g in m["genres"]) and
            (f.period!="classic" or y<2000) and (f.period!="2010s" or 2010<=y<2020))


def run():
    cases = list(scenarios())
    (BASE/"scenarios.json").write_text(json.dumps(cases,indent=2))
    c = catalog()
    file = BASE/"judgments.csv"
    grades = {}
    if file.exists():
        with file.open(encoding="utf8") as stream:
            for row in csv.DictReader(stream):
                if row["grade"] in ("0","1","2","3"):
                    grades[(row["case"],int(row["tmdb_id"]))] = int(row["grade"])
    pool,groups,times = [],{},[]
    for case in cases:
        p = Profile(**case["profile"])
        start = perf_counter()
        result = recommend(p,"compare")
        times.append((perf_counter()-start)*1000)
        ranking = result["rankings"]
        assert bool(p.reference_tmdb_id)==("tfidf" in ranking)
        group = case["split"]+("_seeded" if p.reference_tmdb_id else "_mood")
        table = groups.setdefault(group,{})
        unique = {m["tmdb_id"]:m["title"] for movies in ranking.values() for m in movies[:10]}
        for mid,title in sorted(unique.items()):
            pool.append([case["case"],mid,title,grades.get((case["case"],mid),"")])
        for algorithm,movies in ranking.items():
            row = table.setdefault(algorithm,dict(ids=set(),constraints=[],diversity=[],precision=[],ndcg=[],overlap=[],cases=0))
            row["cases"]+=1
            ids = [m["tmdb_id"] for m in movies]
            assert len(set(ids))==len(ids)
            row["ids"].update(ids)
            row["constraints"].extend(valid(m,p) for m in movies)
            row["diversity"].append(diversity(movies))
            row["overlap"].append(len(set(ids)&{m["tmdb_id"] for m in ranking["hybrid"]})/max(len(ids),1))
            if unique and all((case["case"],mid) in grades for mid in unique):
                g = [grades[case["case"],mid] for mid in ids[:10]]
                ideal = sorted([grades[case["case"],mid] for mid in unique],reverse=True)
                row["precision"].append(sum(x>=2 for x in g[:5])/5)
                row["ndcg"].append(dcg(g)/(dcg(ideal) or 1))
    with (BASE/"review_pool.csv").open("w",encoding="utf8",newline="") as stream:
        writer=csv.writer(stream)
        writer.writerow(["case","tmdb_id","title","grade"])
        writer.writerows(pool)
    for table in groups.values():
        for row in table.values():
            row["coverage"]=round(len(row.pop("ids"))/c.manifest["verified"],4)
            row["graded"]=len(row["precision"])
            for key in ("precision","ndcg","constraints","diversity","overlap"):
                row[key]=round(float(np.mean(row[key])),4) if row[key] else None
    report=dict(catalog=c.manifest["version"],rows=c.manifest["rows"],verified=c.manifest["verified"],
        mood_model=c.manifest["mood_model"],cases=len(cases),weights=WEIGHTS,
        comparison_ms=dict(p50=round(float(np.median(times)),2),p95=round(float(np.percentile(times,95)),2)),groups=groups)
    OUTPUT.write_text(json.dumps(report,indent=2))
    print(json.dumps(report["comparison_ms"]),len(pool),"judgments requested")
    print(groups["held_out_seeded"])


if __name__=="__main__":
    run()
