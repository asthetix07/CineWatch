"""Create the four read-only Cinewatch artifacts from a bulk TMDB CSV."""
import argparse
from datetime import date
import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile
from time import perf_counter
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile
import zlib

import numpy as np
import pandas as pd
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from backend.cinewatch.taxonomy import GENRES, MOODS, WEIGHTS

BASE = Path(__file__).resolve().parents[1]
TARGET = 100_000
BUDGET = 100_000_000
FILES = ("catalog.sqlite", "features.npz", "tfidf_matrix.npz", "manifest.json")
FIELDS = ("id title original_title overview genres tagline release_date runtime poster_path "
          "original_language vote_average vote_count popularity").split()
GENRE_IDS = {name.casefold(): code for code, name in GENRES.items()}


def genre_codes(raw):
    return list(dict.fromkeys(GENRE_IDS[k] for part in raw.split(",")
                              if (k := part.strip().casefold()) in GENRE_IDS))


def source_csv(path, limit=TARGET, chunk_size=50_000):
    """Keep the most popular complete releases, bounded by limit plus one chunk."""
    columns = set(pd.read_csv(path, nrows=0).columns)
    required = set(FIELDS + ["adult", "status"]) - {"tagline", "original_title"}
    if missing := required - columns:
        raise ValueError(f"Missing source columns: {sorted(missing)}")
    selected = columns.intersection(FIELDS + ["adult", "status", "backdrop_path"])
    top = pd.DataFrame()
    scanned = 0
    today = date.today().isoformat()
    for part in pd.read_csv(path, usecols=list(selected), dtype=str, keep_default_na=False,
                            chunksize=chunk_size):
        scanned += len(part)
        part = part.loc[
            part.adult.str.strip().str.lower().isin(["false", "0"])
            & part.status.str.strip().str.lower().eq("released")
            & part.release_date.between("1800-01-01", today)
            & part.title.str.strip().ne("") & part.overview.str.strip().ne("")
            & part.poster_path.str.startswith("/")
            & part.original_language.str.fullmatch("[a-z]{2}")
        ].copy()
        part["title"] = part.title.str.strip()
        part["overview"] = part.overview.str.strip()
        for key in ("id", "runtime", "vote_count", "vote_average", "popularity"):
            part[key] = pd.to_numeric(part[key], errors="coerce").replace([np.inf, -np.inf], 0).fillna(0)
        part["genres"] = part.genres.map(genre_codes)
        part = part.loc[
            part.id.between(1, 2**31-1) & part.id.mod(1).eq(0)
            & part.runtime.between(1, 65535) & part.genres.map(bool)
            & pd.to_datetime(part.release_date, format="%Y-%m-%d", errors="coerce").notna()
        ]
        top = pd.concat([top, part], ignore_index=True)
        top = (top.sort_values(["popularity", "vote_count", "id"], ascending=[False,False,True])
               .drop_duplicates("id").head(limit).reset_index(drop=True))
        if scanned % 250_000 == 0:
            print(f"Scanned {scanned:,} rows. Retained {len(top):,} releases.", flush=True)
    if len(top) != limit:
        raise ValueError(f"Only {len(top):,} eligible releases for target {limit:,}. Check the source CSV.")
    top["id"] = top.id.astype("int32")
    top["vote_average"] = top.vote_average.clip(0, 10)
    top["vote_count"] = top.vote_count.clip(0, 2**31-1).astype("int32")
    for key in ("tagline", "original_title"):
        if key not in top:
            top[key] = ""
    top["original_title"] = top.original_title.where(top.original_title.str.strip().ne(""), top.title)
    movies = top.to_dict("records")
    for m in movies:
        m["genres"] = [{"id": g, "name": GENRES[g]} for g in m["genres"]]
    print(f"Selected {len(movies):,} distinct TMDB IDs from {scanned:,} rows.", flush=True)
    return movies


def mood_features(similarities, genre, intensity):
    """Ten byte scores per movie. Missing lexical signals count as zero."""
    low, high = np.percentile(similarities, [5, 99], axis=0)
    sims = np.clip((similarities - low) / np.maximum(high - low, .001), 0, 1)
    def match(tags):
        return genre[:, np.isin(list(GENRES), tags)].any(axis=1)

    scores = []
    for j, (_, _, good, bad, target) in enumerate(MOODS.values()):
        value = .55 * match(good) + .25 * sims[:, j] + .20 * (1 - abs(intensity - target))
        value -= .35 * match(bad)
        scores.append(np.clip(value, 0, 1))
    return np.rint(np.stack(scores, axis=1) * 255).astype("uint8")


def story_index(movies):
    texts = (" ".join([m["overview"], m.get("tagline") or "", *(g["name"] for g in m["genres"])])
             for m in movies)
    vectorizer = TfidfVectorizer(max_features=50_000, stop_words="english", dtype=np.float32,
                                 sublinear_tf=True)
    matrix = vectorizer.fit_transform(texts).tocsr()
    profiles = vectorizer.transform([p[1] for p in MOODS.values()])
    similarities = (matrix @ profiles.T).toarray()
    # Limit storage per long synopsis. Re-normalize before cosine comparisons.
    for row in np.flatnonzero(np.diff(matrix.indptr) > 48):
        values = matrix.data[matrix.indptr[row]:matrix.indptr[row+1]]
        values[np.argpartition(values, -48)[:-48]] = 0
    matrix.eliminate_zeros()
    matrix.sort_indices()
    normalize(matrix, copy=False)
    if not np.isfinite(matrix.data).all() or np.any(np.diff(matrix.indptr) == 0):
        raise ValueError("Invalid or empty TF-IDF rows")
    return matrix, similarities


def write_database(path, titles, movies):
    db = sqlite3.connect(path)
    try:
        db.executescript("""
          CREATE TABLE titles(idx INTEGER PRIMARY KEY, name TEXT, norm TEXT);
          CREATE TABLE movies(idx INTEGER PRIMARY KEY, id INTEGER UNIQUE, title TEXT, original TEXT,
              release TEXT, poster TEXT, backdrop TEXT, overview BLOB, tagline TEXT, collection_id INTEGER);
        """)
        with db:
            db.executemany("INSERT INTO titles VALUES(?,?,?)",
                           ((i,t,t.strip().casefold()) for i,t in enumerate(titles)))
            db.execute("CREATE INDEX title_lookup ON titles(norm)")
            db.executemany("INSERT INTO movies VALUES(?,?,?,?,?,?,?,?,?,?)",
                ((i,m["id"],m["title"],m["original_title"],m["release_date"],m.get("poster_path"),
                  m.get("backdrop_path") or None,zlib.compress(m["overview"].encode(),level=3),
                  m["tagline"],(m.get("belongs_to_collection") or {}).get("id"))
                 for i,m in enumerate(movies)))
    finally:
        db.close()


def build(out, csv=None, limit=TARGET, cache=BASE/"build/.cache"):
    start = perf_counter()
    if csv is not None:
        movies = source_csv(csv, limit)
        titles = [m["title"] for m in movies]
        rows = np.arange(len(movies), dtype="i4")
    else:
        from backend.build.legacy import source_pickles
        titles, matrix, movies, rows = source_pickles(BASE/"res", cache)
    print(f"Loaded metadata in {perf_counter()-start:.1f}s. Computing TF-IDF and moods.", flush=True)
    verified, similarities = story_index(movies)
    arrays = {}
    if csv is not None:
        matrix = verified
    else:
        from collections import Counter
        counts = Counter(rows)
        arrays.update(data=verified.data, indices=verified.indices, indptr=verified.indptr,
                      shape=verified.shape, ambiguous=[counts[i]>1 for i in rows])
    sparse.save_npz(out/"tfidf_matrix.npz", matrix)
    tags = [{g["id"] for g in m["genres"]} for m in movies]
    genre = np.asarray([[g in tag for g in GENRES] for tag in tags], dtype=bool)
    intensity = np.array([max([.95 if g in (27,10752) else .8 if g in (28,53,80) else
                       .55 if g in (18,9648,12,878) else .2 for g in tag] or [.5]) for tag in tags], dtype="f")
    moods = mood_features(similarities, genre, intensity)
    for key, dtype in {"id":"i4","runtime":"u2","vote_average":"f","vote_count":"i4",
                       "original_language":"U2","popularity":"f"}.items():
        arrays[key] = np.array([m[key] or ("" if dtype=="U2" else 0) for m in movies], dtype=dtype)
    np.savez_compressed(out/"features.npz", **arrays, rows=np.array(rows,dtype="i4"), genre=genre,
        year=np.array([m["release_date"][:4] for m in movies], dtype="i2"), moods=moods, intensity=intensity)
    print(f"Scoring complete at {perf_counter()-start:.1f}s. Writing movie metadata.", flush=True)
    write_database(out/"catalog.sqlite", titles, movies)
    sums = {}
    for name in FILES[:-1]:
        with (out/name).open("rb") as f:
            sums[name] = hashlib.file_digest(f, "sha256").hexdigest()
    manifest = dict(schema=2, built=date.today().isoformat(), version=hashlib.sha256(json.dumps(sums).encode()).hexdigest()[:12],
                    source="csv" if csv is not None else "pickle+tmdb", mood_model="TF-IDF + genre rules + intensity",
                    rows=len(titles), verified=len(movies), moods=list(MOODS), genres=list(GENRES), weights=WEIGHTS, checksums=sums)
    (out/"manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"Catalog built in {perf_counter()-start:.1f}s.", flush=True)


def verify(out, expected=None):
    from backend.cinewatch.catalog import Catalog
    c = Catalog(out)
    if expected is not None and (len(c.by_id) != expected or c.matrix.shape[0] != expected
                                 or not np.array_equal(c.f["rows"], np.arange(expected))):
        raise ValueError("Metadata and story index must cover the same releases")
    for name in FILES:
        print(f"{name}: {(out/name).stat().st_size/1e6:.2f} MB")
    size = sum((out/name).stat().st_size for name in FILES)
    if size > BUDGET:
        raise ValueError(f"Catalog size {size/1e6:.2f} MB exceeds the 100 MB deployment target.")
    print(f"Verified {len(c.by_id):,} movie IDs, {c.matrix.shape[0]:,} TF-IDF rows, {size/1e6:.2f} MB total.")
    return c.manifest


def package(out, archive, expected=TARGET):
    verify(out, expected)
    with ZipFile(archive, "w") as bundle:
        for name in FILES:
            method = ZIP_STORED if name.endswith(".npz") else ZIP_DEFLATED
            bundle.write(out/name, name, compress_type=method)
    print(f"Download size: {archive.stat().st_size/1e6:.2f} MB")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--csv", type=Path)
    p.add_argument("--limit", type=int, default=TARGET)
    p.add_argument("--out", type=Path, default=BASE/"res")
    args = p.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=BASE/"build", prefix="staging") as temp:
        folder = Path(temp)
        build(folder, args.csv, args.limit)
        checked = verify(folder, args.limit if args.csv else None)
        active = args.out/"manifest.json"
        if active.exists() and checked["verified"] < json.loads(active.read_text())["verified"]:
            raise ValueError("Fewer releases than the active catalog. Use a separate --out folder.")
        for name in FILES:
            (folder/name).replace(args.out/name)
