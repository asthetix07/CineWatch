"""Offline, small-fixture checks of the same CSV path used in Colab."""
import csv
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

import numpy as np

from backend.build.catalog import FILES, build, mood_features, package, source_csv, verify
from backend.cinewatch.catalog import Catalog
from backend.cinewatch.taxonomy import GENRES, MOODS


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.csv = self.root/"source.csv"
        self.default = dict(id="1", title="Arrival", original_title="Arrival", overview="An alien mystery",
                            tagline="A strange encounter", genres="Science Fiction, Mystery", adult="False",
                            status="Released", release_date="2016-11-11", runtime="116",
                            original_language="en", popularity="9.8", vote_average="8.1", vote_count="20",
                            poster_path="/film.jpg", backdrop_path="/wide.jpg")

    def write(self, *movies):
        with self.csv.open("w", encoding="utf8", newline="") as output:
            writer = csv.DictWriter(output, fieldnames=self.default.keys())
            writer.writeheader()
            for m in movies:
                writer.writerow({**self.default, **m})

    def test_filter_across_chunks(self):
        self.write({"id":"1","popularity":"1"}, {"id":"2"}, {"id":"1","popularity":"45"},
                   {"id":"3","adult":"True"}, {"id":"4","status":"Planned"}, {"id":"5","runtime":"0"},
                   {"id":"6","genres":""}, {"id":"7","release_date":"2020-02-31"},
                   {"id":"8","original_language":""},{"id":"9","release_date":"2999-01-01"},
                   {"id":"10","overview":"   "}, {"id":"11","poster_path":""}, {"id":"bad"})
        rows=source_csv(self.csv, 2, chunk_size=2)
        self.assertEqual([r["id"] for r in rows],[1,2])
        self.assertEqual(rows[0]["popularity"],45)
        with self.assertRaisesRegex(ValueError,"eligible releases"):
            source_csv(self.csv, 3)
        self.csv.write_text("title,overview\nfilm,text\n")
        with self.assertRaisesRegex(ValueError,"Missing source columns"):
            source_csv(self.csv, 1)

    def test_export_and_runtime(self):
        self.write({}, {"id":"2","release_date":"1990-10-12","original_language":"hi",
                        "genres":"Comedy, Romance", "overview":"Warm friendship and laughter"},
                   {"id":"3","title":"A journey","genres":"Adventure",
                    "overview":" ".join(f"exploration{i}" for i in range(120))})
        build(self.root,self.csv,3)
        archive=self.root/"bundle.zip"
        package(self.root,archive,expected=3)
        with ZipFile(archive) as z:
            self.assertEqual(set(z.namelist()),set(FILES))
            z.extractall(self.root/"runtime")
        c=Catalog(self.root/"runtime")
        self.assertEqual(c.manifest["rows"],c.manifest["verified"])
        self.assertEqual(c.f["moods"].dtype,np.uint8)
        self.assertEqual(c.moods.shape,(3,10))
        self.assertLessEqual(np.diff(c.matrix.indptr).max(),48)
        np.testing.assert_allclose(c.matrix.multiply(c.matrix).sum(axis=1),1,atol=1e-5)
        self.assertEqual(c.search("Arrival",1990)[0]["tmdb_id"],2)
        self.assertEqual(c.search("Arrival",2016)[0]["tmdb_id"],1)
        m=c.cards([c.by_id[2]],True)[0]
        self.assertEqual(m["overview"],"Warm friendship and laughter")
        self.assertEqual(m["original_language"],"hi")
        self.assertTrue(m["backdrop_url"].endswith("/wide.jpg"))
        self.assertEqual({g["id"] for g in m["genres"]},{35,10749})
        with self.assertRaisesRegex(ValueError,"same releases"):
            verify(self.root,4)

    def test_mood_rules(self):
        genres=np.zeros((2,len(GENRES)),dtype=bool)
        genres[0,list(GENRES).index(35)]=True
        genres[1,list(GENRES).index(27)]=True
        scores=mood_features(np.zeros((2,len(MOODS))),genres,np.array([.2,.95]))
        for name in ("comfort","laughter","relaxation"):
            j=list(MOODS).index(name)
            self.assertGreater(scores[0,j],scores[1,j])
        j=list(MOODS).index("fear")
        self.assertGreater(scores[1,j],scores[0,j])

    def test_notebook_is_self_contained(self):
        nb=json.loads((Path(__file__).parents[1]/"build"/"refresh_movies_colab.ipynb").read_text(encoding="utf8"))
        code="\n".join("".join(cell["source"]) for cell in nb["cells"] if cell["cell_type"]=="code")
        self.assertIn("kagglehub.dataset_download",code)
        self.assertIn("TARGET = 100_000",code)
        self.assertNotIn("files.upload(",code)
        self.assertNotIn("API_KEY",code)
        self.assertNotIn("httpx",code)
        self.assertNotIn("sentence_transformers",code)
