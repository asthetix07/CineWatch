import asyncio
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
import numpy as np

from backend.main import app
from backend.cinewatch.catalog import Catalog, catalog, ROOT
from backend.cinewatch.models import Profile
from backend.cinewatch.ranking import signals
from backend.cinewatch.integrations.cloudflare import validate
from backend.cinewatch.integrations.tmdb import split_query

BASE = dict(desired_moods=["comfort"], current_moods=["stressed"])


class APITest(unittest.TestCase):
    def setUp(self):
        self.env=patch.dict(os.environ,TMDB_READ_TOKEN="",TMDB_API_KEY="",CLOUDFLARE_ACCOUNT_ID="",CLOUDFLARE_API_TOKEN="",
                            CLOUDFLARE_RERANK_MODEL="",INTERNAL_API_SECRET="",AI_RERANK_ENABLED="true",
                            AI_MAX_CANDIDATES="30",AI_RERANK_TIMEOUT_SECONDS="5")
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client=self.enterContext(TestClient(app))

    def post(self, route, body=BASE, secret=""):
        r=self.client.post("/recommend/"+route,json=body,headers={"X-Internal-Secret":secret})
        self.assertEqual(r.status_code,200,r.text[:180])
        return r.json()

    def test_health(self):
        self.assertEqual(self.client.get("/health").json()["status"],"ok")
        data=self.client.get("/health/catalog").json()
        self.assertGreater(data["verified"],0)
        self.assertFalse(data["ai_available"])

    def test_catalog_ids_are_not_published(self):
        self.assertEqual(self.client.get("/catalog/movie-ids").status_code, 404)

    def test_home_candidate_pools(self):
        c=catalog()
        top=self.client.get("/home?category=top_rated&candidates=true").json()
        gems=self.client.get("/home?category=gems&candidates=true").json()
        self.assertEqual(len(top),150)
        self.assertTrue(300<=len(gems)<=400)
        for pool in (top,gems):
            self.assertEqual(len(pool),len({m["tmdb_id"] for m in pool}))
            self.assertTrue(all("backdrop_url" not in m for m in pool))
        ix=[c.by_id[m["tmdb_id"]] for m in gems]
        votes=c.f["vote_count"][ix]
        self.assertTrue(np.all((votes>=80)&(votes<=1500)))
        self.assertTrue(np.all((c.quality[ix]>=.65)&(c.novelty[ix]>=.32)))
        score=.8*c.quality[ix]+.2*c.novelty[ix]
        self.assertTrue(np.all(np.diff(score)<=0))
        page=self.client.get("/home?category=gems&limit=20&page=2").json()
        self.assertEqual([m["tmdb_id"] for m in page],[m["tmdb_id"] for m in gems[20:40]])
        self.assertEqual(self.client.get("/home?category=trending&candidates=true").status_code,400)

    def test_live_top_candidates_merge_with_catalog(self):
        os.environ["TMDB_READ_TOKEN"]="test"
        def handler(req):
            self.assertEqual(req.url.path,"/3/movie/top_rated")
            return httpx.Response(200,json={"results":[dict(id=999999999,title="New release"),
                dict(id=238,title="The Godfather"),dict(id=998888888,title="Excluded",adult=True)]})
        self.mock(handler)
        movies=self.client.get("/home?category=top_rated&candidates=true").json()
        ids=[m["tmdb_id"] for m in movies]
        self.assertEqual(ids[:2],[999999999,238])
        self.assertNotIn(998888888,ids)
        self.assertEqual(len(set(ids)),150)

    def test_legacy_pickle_search(self):
        r=self.client.get("/recommend/tfidf?title=Inception").json()
        self.assertEqual(len(r),10)
        self.assertNotIn("Inception",[m["title"] for m in r])
        self.assertGreater(r[0]["score"],r[-1]["score"])
        self.assertEqual(self.client.get("/recommend/tfidf?title=NotAMovie_xyz").status_code,404)

    def test_search_year(self):
        self.assertEqual(split_query("1917"),("1917",None))
        self.assertEqual(split_query("2012"),("2012",None))
        self.assertEqual(split_query("Dune 2021"),("Dune",2021))
        for year,mid in [(1984,841),(2021,438631)]:
            self.assertEqual(self.client.get("/search/suggest",params={"query":f"Dune ({year})"}).json()[0]["tmdb_id"],mid)
            detail=self.client.get(f"/movie/search?query=Dune&tmdb_id={mid}").json()
            self.assertEqual(detail["movie_details"]["release_date"][:4],str(year))
            self.assertTrue(detail["tfidf_recommendations"])

    def test_constraints_and_weights(self):
        prefs={"max_runtime":120,"languages":["en"],"excluded_genres":[27],"period":"2010s"}
        r=self.post("compare",dict(BASE,preferences=prefs,reference_tmdb_id=27205,excluded_movie_ids=[841,438631]))
        self.assertAlmostEqual(sum(r["weights"].values()),1)
        self.assertNotIn("personal",r["weights"])
        for movies in r["rankings"].values():
            self.assertEqual(len(movies),12)
            self.assertEqual(len(set(m["tmdb_id"] for m in movies)),12)
            for m in movies:
                self.assertNotIn(m["tmdb_id"],[841,438631,27205])
                self.assertTrue(0<m["runtime"]<=120)
                self.assertEqual(m["original_language"],"en")
                self.assertTrue(m["release_date"].startswith("201"))
                self.assertNotIn(27,[g["id"] for g in m["genres"]])
                self.assertTrue(m["reasons"])
                self.assertTrue(all(0<=v<=1 for v in m["signals"].values()))

    def test_no_matches(self):
        r=self.post("hybrid",dict(BASE,preferences={"max_runtime":1,"languages":["hi"]}))
        self.assertEqual(r["results"],[])
        self.assertIn("runtime",r["relax"])

    def test_library_centroid(self):
        c=catalog()
        # Compare the sparse implementation with an explicit weighted vector.
        matrix=c.local if c.local is not None else c.story
        centroid=(matrix[c.by_id[27205]]+matrix[c.by_id[157336]]+.35*matrix[c.by_id[841]]).toarray().ravel()
        expected=matrix @ (centroid/np.linalg.norm(centroid))
        actual=c.library_similarity([27205,157336],[841])
        np.testing.assert_allclose(actual,expected,atol=1e-6)
        self.assertGreater(actual[c.by_id[27205]],actual[c.by_id[841]])

    def test_personalized(self):
        body=dict(liked_movie_ids=[27205,157336],saved_movie_ids=[841],excluded_movie_ids=[438631])
        response=self.client.post("/recommend/personalized",json=body)
        self.assertEqual(response.headers["cache-control"],"private, no-store")
        r=response.json()
        self.assertFalse(r["fallback_used"])
        self.assertEqual(r["seed_counts"],dict(liked=2,saved=1))
        ids={m["tmdb_id"] for m in r["results"]}
        self.assertEqual(len(ids),12)
        self.assertTrue(ids.isdisjoint({27205,157336,841,438631}))
        self.assertIn("library",r["results"][0]["signals"])
        self.assertNotIn("mood",r["results"][0]["signals"])
        repeat=self.post("personalized",dict(body,liked_movie_ids=[157336,27205,27205],
                                            saved_movie_ids=[841,841,27205,999999999]))
        self.assertEqual(r,repeat)
        likes_only=self.post("personalized",dict(body,saved_movie_ids=[]))
        self.assertNotEqual([m["tmdb_id"] for m in r["results"]],[m["tmdb_id"] for m in likes_only["results"]])

    def test_bookmark_with_quiz_and_fallback(self):
        body=dict(BASE,preferences={"languages":["en"],"max_runtime":120},limit=5)
        r=self.post("personalized",dict(body,saved_movie_ids=[841]))
        self.assertEqual(r["seed_counts"],dict(liked=0,saved=1))
        self.assertEqual(len(r["results"]),5)
        for m in r["results"]:
            self.assertIn("mood",m["signals"])
            self.assertIn("library",m["signals"])
            self.assertLessEqual(m["runtime"],120)
            self.assertEqual(m["original_language"],"en")
        fallback=self.post("personalized",dict(body,liked_movie_ids=[999999999]))
        self.assertTrue(fallback["fallback_used"])
        self.assertNotIn("library",fallback["results"][0]["signals"])
        self.assertEqual(fallback["seed_counts"],dict(liked=0,saved=0))
        for invalid in [{"liked_movie_ids":[0]},{"saved_movie_ids":[1]*5001},{"desired_moods":["unknown"]}]:
            self.assertEqual(self.client.post("/recommend/personalized",json=invalid).status_code,422)
        self.assertEqual(self.client.post("/recommend/hybrid",json=dict(BASE,saved_movie_ids=[841])).status_code,422)

    def test_group(self):
        p=Profile(desired_moods=["fear"],partner_moods=["comfort"])
        c=catalog()
        actual=signals(c,p)[0]["mood"]
        a,b=c.moods[:,-1],c.moods[:,0]
        np.testing.assert_allclose(actual,2*a*b/np.maximum(a+b,1e-6))
        body=p.model_dump()
        r=self.post("group",body)
        pick=self.post("surprise",body)["results"][0]
        self.assertIn(pick["tmdb_id"],[m["tmdb_id"] for m in r["results"][:5]])

    def test_invalid(self):
        for q in [{},dict(BASE,desired_moods=["other"]),dict(BASE,weights={"mood":-1}),dict(BASE,limit=200),
                  dict(BASE,preferences={"languages":["evil"]}),dict(BASE,documents=["arbitrary"])]:
            self.assertEqual(self.client.post("/recommend/hybrid",json=q).status_code,422)

    def mock(self,handler):
        old=app.state.client
        fake=httpx.AsyncClient(transport=httpx.MockTransport(handler))
        app.state.client=fake
        self.addCleanup(setattr,app.state,"client",old)
        self.addCleanup(asyncio.run,fake.aclose())

    def test_tmdb_request(self):
        os.environ["TMDB_API_KEY"]="test"
        def handler(req):
            self.assertEqual(req.url.params["api_key"],"test")
            self.assertNotIn("authorization",req.headers)
            self.assertEqual(req.url.params["primary_release_year"],"1984")
            return httpx.Response(200,json={"results":[dict(id=841,title="Dune")]})
        self.mock(handler)
        r=self.client.get("/tmdb/search?query=Dune%201984").json()
        self.assertEqual(r["results"][0]["id"],841)
        self.assertEqual(r["cards"][0]["tmdb_id"],841)

    def test_tmdb_bearer_takes_precedence(self):
        os.environ.update(TMDB_READ_TOKEN="read-token",TMDB_API_KEY="old-key")
        def handler(req):
            self.assertEqual(req.headers["authorization"],"Bearer read-token")
            self.assertNotIn("api_key",req.url.params)
            self.assertNotIn("read-token",str(req.url))
            return httpx.Response(200,json={"results":[]})
        self.mock(handler)
        self.assertEqual(self.client.get("/home?category=now_playing").json(),[])

    def test_movie_not_found_and_fallback(self):
        os.environ["TMDB_API_KEY"]="test"
        self.mock(lambda request: httpx.Response(404))
        missing=self.client.get("/movie/search?query=details&tmdb_id=999999999")
        self.assertEqual(missing.status_code,404)
        self.assertEqual(self.client.get("/movie/id/841").json()["title"],"Dune")

    def test_no_key(self):
        self.assertTrue(self.post("rerank")["fallback_used"])

    def test_reranker(self):
        os.environ.update(CLOUDFLARE_ACCOUNT_ID="account",CLOUDFLARE_API_TOKEN="key",INTERNAL_API_SECRET="secret")
        calls=[]
        def handler(req):
            self.assertEqual(str(req.url),"https://api.cloudflare.com/client/v4/accounts/account/ai/run/@cf/baai/bge-reranker-base")
            payload=json.loads(req.content)
            self.assertEqual(set(payload),{"query","contexts","top_k"})
            self.assertTrue(all(set(row)=={"text"} and row["text"] for row in payload["contexts"]))
            self.assertNotIn("stressed",payload["query"])
            self.assertEqual(req.headers["authorization"],"Bearer key")
            n=len(payload["contexts"])
            self.assertEqual(n,30)
            self.assertEqual(payload["top_k"],n)
            calls.append(n)
            rows=[dict(id=i,score=i/n) for i in reversed(range(n))]
            return httpx.Response(200,json={"success":True,"result":{"response":rows}})
        self.mock(handler)
        local=self.post("hybrid",dict(BASE,limit=30))
        self.assertEqual(self.client.post("/recommend/rerank",json=BASE).status_code,403)
        self.assertFalse(calls)
        ai=self.post("rerank",secret="secret")
        self.assertEqual(ai["results"][0]["tmdb_id"],local["results"][-1]["tmdb_id"])
        self.assertEqual(len(calls),1)
        self.assertEqual(len(ai["results"]),12)
        self.assertEqual(ai["results"][0]["rank"],1)
        self.assertAlmostEqual(ai["results"][0]["relevance_score"],29/30)
        self.assertEqual(ai["model"],local["rerank_model"])
        self.assertFalse(ai["fallback_used"])

    def test_configured_model_and_candidate_limit(self):
        os.environ.update(CLOUDFLARE_ACCOUNT_ID="account",CLOUDFLARE_API_TOKEN="key",INTERNAL_API_SECRET="secret",
                          CLOUDFLARE_RERANK_MODEL=" @cf/test/model ",AI_MAX_CANDIDATES="2")
        def handler(req):
            self.assertTrue(req.url.path.endswith("/ai/run/@cf/test/model"))
            self.assertEqual(len(json.loads(req.content)["contexts"]),2)
            rows=[dict(id=1,score=0.8),dict(id=0,score=0.2)]
            return httpx.Response(200,json={"success":True,"result":{"response":rows}})
        self.mock(handler)
        self.assertEqual(self.client.get("/health/catalog").json()["rerank_model"],"@cf/test/model")
        self.assertEqual(self.post("compare")["rerank_model"],"@cf/test/model")
        self.assertTrue(self.post("rerank",secret="secret")["fallback_used"])
        ai=self.post("rerank",dict(BASE,limit=1),secret="secret")
        self.assertEqual(ai["model"],"@cf/test/model")
        self.assertEqual(len(ai["results"]),1)

    def test_failure_fallback(self):
        os.environ.update(CLOUDFLARE_ACCOUNT_ID="account",CLOUDFLARE_API_TOKEN="key",INTERNAL_API_SECRET="secret")
        for status in (402,429,500,200,0):
            def handler(req):
                if not status:
                    raise httpx.ReadTimeout("timeout")
                return httpx.Response(status,json={"success":False,"result":{"response":[]}})
            self.mock(handler)
            r=self.post("rerank",secret="secret")
            self.assertTrue(r["fallback_used"])
            self.assertEqual(r["results"],self.post("hybrid")["results"])

    def test_index_validation(self):
        for indices,s in [([0],1),([0,0],1),([0,2],1),([0,1],float("nan")),([-1,1],1),([False,1],1),([0,1],"1")]:
            with self.assertRaises(ValueError):
                validate({"success":True,"result":{"response":[dict(id=i,score=s) for i in indices]}},2)

    def test_corrupt_artifacts(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)
            shutil.copy(ROOT/"manifest.json",path)
            (path/"catalog.sqlite").write_bytes(b"invalid")
            with self.assertRaises(ValueError):
                Catalog(path)
