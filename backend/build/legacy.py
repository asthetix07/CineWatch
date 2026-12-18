"""Local rebuild support for the original trusted pickles and TMDB cache."""
import json
import pickle


def source_pickles(res, cache):
    def read(name):
        with (res / (name + ".pkl")).open("rb") as file:
            return pickle.load(file)
    df, lookup, matrix = read("df"), read("indices"), read("tfidf_matrix")
    titles = df.title.tolist()
    if len(titles) != matrix.shape[0] or any(lookup.get(t) != i for i,t in enumerate(titles)):
        raise ValueError("Pickle row mappings differ")
    index = {k.casefold():v for k,v in lookup.items()}
    movies = [json.loads(f.read_text(encoding="utf8")) for f in sorted(cache.glob("*.json"))]
    if not movies:
        raise ValueError("No cached TMDB metadata. Use the bulk CSV notebook for a full catalog.")
    return titles, matrix.tocsr(), movies, [index[m["title"].casefold()] for m in movies]
