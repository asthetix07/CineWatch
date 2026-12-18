import hashlib
import json
import sqlite3
import threading
import zlib
from contextlib import closing
from pathlib import Path

import numpy as np
from scipy import sparse
from fastapi import HTTPException

from .taxonomy import GENRES, MOODS, WEIGHTS

ROOT = Path(__file__).resolve().parents[1]/"res"
IMAGE = "https://image.tmdb.org/t/p/"
_lock = threading.Lock()
_instance = None


def image(path, size="w500"):
    return IMAGE + size + path if path and path.startswith("/") else None


def top(scores, n):
    n = min(len(scores), n)
    if not n:
        return np.array([], dtype=int)
    ix = np.argpartition(-scores, n-1)[:n]
    return ix[np.lexsort((ix,-scores[ix]))]


class Catalog:
    def __init__(self, folder=ROOT):
        self.manifest = m = json.loads((folder/"manifest.json").read_text())
        if m["schema"] != 2 or m["moods"] != list(MOODS) or m["genres"] != list(GENRES) or m["weights"] != WEIGHTS:
            raise ValueError("Incompatible catalog")
        for name in ("catalog.sqlite","tfidf_matrix.npz","features.npz"):
            with (folder/name).open("rb") as f:
                if hashlib.file_digest(f,"sha256").hexdigest() != m["checksums"][name]:
                    raise ValueError("Catalog checksum mismatch")
        self.uri = (folder/"catalog.sqlite").resolve().as_uri()+"?mode=ro&immutable=1"
        with np.load(folder/"features.npz", allow_pickle=False) as z:
            self.f = {key:z[key] for key in z.files}
        f = self.f
        self.matrix = sparse.load_npz(folder/"tfidf_matrix.npz")
        self.story = self.matrix if m["source"]=="csv" else self.matrix[f["rows"]]
        self.local = sparse.csr_matrix((f["data"],f["indices"],f["indptr"]),shape=tuple(f["shape"])) if "data" in f else None
        self.by_id = {int(mid):i for i,mid in enumerate(f["id"])}
        self.moods = f["moods"].astype("f") / 255
        self.genre = f["genre"].astype("f")
        self.languages = sorted(set(f["original_language"].tolist())-{""})
        with self.db() as db:
            ids = [x[0] for x in db.execute("SELECT id FROM movies ORDER BY idx")]
        if (ids != f["id"].tolist() or len(self.by_id) != m["verified"]
                or self.matrix.shape[0] != m["rows"] or self.moods.shape != (len(ids),len(MOODS))):
            raise ValueError("Invalid row mapping")
        votes = f["vote_count"]
        self.quality = (votes*f["vote_average"]+100*6.3)/(votes+100)/10
        self.novelty = 1 - np.argsort(np.argsort(f["popularity"])) / max(len(ids)-1,1)

    def db(self):
        return closing(sqlite3.connect(self.uri, uri=True))

    def cards(self, indices, detail=False):
        indices = list(map(int,indices))
        if not indices:
            return []
        f = self.f
        cols = "idx,title,original,release,poster,backdrop,collection_id" + (",overview,tagline" if detail else "")
        with self.db() as db:
            rows = {r[0]:r for r in db.execute(f"SELECT {cols} FROM movies WHERE idx IN ({','.join('?' for _ in indices)})",indices)}
        out = []
        for i in indices:
            row = rows[i]
            card = dict(tmdb_id=int(f["id"][i]),title=row[1],original_title=row[2],release_date=row[3],
                poster_url=image(row[4]),backdrop_url=image(row[5],"w1280"),collection_id=row[6],
                original_language=str(f["original_language"][i]),runtime=int(f["runtime"][i]),
                vote_average=round(float(f["vote_average"][i]),1),vote_count=int(f["vote_count"][i]),
                genres=[dict(id=g,name=GENRES[g]) for j,g in enumerate(GENRES) if f["genre"][i,j]],
                moods=[list(MOODS)[j] for j in top(self.moods[i],2)], indexed=True)
            if detail:
                card.update(overview=zlib.decompress(row[7]).decode(),tagline=row[8])
            out.append(card)
        return out

    def search(self, query, year=None, limit=20):
        with self.db() as db:
            rows = db.execute("""SELECT idx FROM movies WHERE
                (instr(lower(title),lower(?)) OR instr(lower(original),lower(?)))
                AND (? IS NULL OR substr(release,1,4)=?)
                ORDER BY lower(title)=lower(?) DESC, length(title), idx LIMIT ?""",
                (query,query,year,str(year),query,limit))
            return self.cards([x[0] for x in rows])

    def similarity(self, i):
        values = (self.story @ self.story[i].T).toarray().ravel()
        if self.local is not None:
            alt = (self.local @ self.local[i].T).toarray().ravel()
            values = np.where(self.f["ambiguous"] | self.f["ambiguous"][i],alt,.5*(values+alt))
        return np.clip(values,0,1)

    def library_similarity(self, liked, saved):
        # Use the verified overview index for legacy catalogs with title collisions.
        matrix = self.local if self.local is not None else self.story
        rows = [self.by_id[mid] for mid in (*liked, *saved)]
        weights = np.array([1.0]*len(liked) + [.35]*len(saved), dtype=matrix.dtype)
        # Only the vocabulary-sized centroid is dense. The movie rows have unit norm.
        centroid = matrix[rows].T @ weights
        norm = np.linalg.norm(centroid)
        if not norm:
            return None
        return np.clip(matrix @ (centroid / norm), 0, 1)

    def legacy(self, title, n):
        with self.db() as db:
            row = db.execute("SELECT idx FROM titles WHERE norm=? ORDER BY idx LIMIT 1",(title.strip().casefold(),)).fetchone()
            if not row:
                raise HTTPException(404, "Title not found in local dataset")
            scores = (self.matrix @ self.matrix[row[0]].T).toarray().ravel()
            scores[row[0]] = -1
            return [dict(title=db.execute("SELECT name FROM titles WHERE idx=?",(int(i),)).fetchone()[0],
                         score=float(scores[i])) for i in top(scores,n)]


def catalog():
    global _instance
    with _lock:
        if _instance is None:
            try:
                _instance = Catalog()
            except (OSError, ValueError, KeyError, IndexError, sqlite3.Error) as e:
                raise HTTPException(503,"Recommendation catalog unavailable") from e
    return _instance


def optional_catalog():
    """Allow live TMDB data and mood options to work when local data is unavailable."""
    try:
        return catalog()
    except HTTPException:
        return None
