"""Regenerate the standalone CPU Colab notebook from the tested catalog builder."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cells = []


def cell(text, kind="code"):
    entry = dict(cell_type=kind, metadata={}, source=text.strip().splitlines(keepends=True), id=f"cw-{len(cells)}")
    if kind == "code":
        entry.update(outputs=[], execution_count=None)
    cells.append(entry)


cell("""
# Cinewatch · Build 100,000 enriched movies

Use a **CPU runtime** and **Runtime → Run all**. Allow roughly 5–15 minutes for setup,
download, processing and packaging. The timer below measures your actual session.

The notebook reads one [bulk TMDB dataset](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies).
It needs no TMDB, Google or OpenRouter API keys, GPU, existing pickle files or per-film requests.
Leave the CSV path blank for automatic download. If Kaggle is unavailable, upload the extracted
CSV to Colab and enter its path below.

The selection is rebuilt from the most popular eligible TMDB IDs. The original title-only
pickles cannot uniquely identify remakes, so the new set can differ. The old catalog stays
in place until you install the downloaded files.
""", "markdown")
cell("""
from time import perf_counter
started = perf_counter()
%pip install -q kagglehub scikit-learn fastapi
from pathlib import Path
import os, sys, tempfile
from google.colab import files
csv_path = "" # @param {type:"string"}
workspace = Path(tempfile.mkdtemp(prefix="cinewatch-", dir="/content"))
os.chdir(workspace)
sys.path.insert(0, str(workspace))
for name in ["backend", "backend/build", "backend/cinewatch", "export"]:
    Path(name).mkdir(exist_ok=True)
    if name.startswith("backend"):
        (Path(name)/"__init__.py").touch()
print(f"Setup took {perf_counter()-started:.1f}s")
""")
cell("""
## 1. Get the movie CSV

Choose the movie table by its columns. If multiple source tables match, set the CSV path explicitly.
""", "markdown")
cell("""
import csv
download_started = perf_counter()
if csv_path.strip():
    source = Path(csv_path.strip()).expanduser()
    if not source.is_file():
        raise FileNotFoundError(source)
else:
    import kagglehub
    folder = Path(kagglehub.dataset_download("asaniczka/tmdb-movies-dataset-2023-930k-movies"))
    candidates = []
    for path in folder.rglob("*.csv"):
        with path.open(encoding="utf-8-sig", newline="") as stream:
            header = set(next(csv.reader(stream), []))
        if {"id","title","overview","genres","release_date","popularity","runtime","poster_path"} <= header:
            candidates.append(path)
    if len(candidates) != 1:
        raise ValueError(f"Set csv_path to the extracted movie CSV. Matching files: {candidates}")
    source = candidates[0]
print(f"Source {source.name} · {source.stat().st_size/1e6:.1f} MB · {perf_counter()-download_started:.1f}s")
""")
cell("""
## 2. Prepare Cinewatch's scoring rules and reader

Run these code cells unchanged. Mood matching combines genre preferences and penalties,
intensity and TF-IDF matches against ten descriptions. Only ten byte-sized mood scores
per movie are stored. No model weights, external AI service or API secrets are required.
""", "markdown")
for file in ("cinewatch/taxonomy.py", "cinewatch/catalog.py", "build/catalog.py"):
    cell("%%writefile backend/" + file + "\n" + (root/file).read_text(encoding="utf8"))
cell("""
## 3. Build, verify and package

Keep released, non-adult movies with a valid date, original language, known genre, positive
runtime, title, overview and poster path. Deduplicate on TMDB ID. Pack the sparse story
matrix, compressed text and local scoring data. The export checks row alignment, unique
IDs, checksums, and a 100 MB uncompressed catalog budget before creating the archive.
""", "markdown")
cell("""
import subprocess
build_started = perf_counter()
# A clean process also makes re-running the notebook independent of previously imported modules.
script = '''
import sys, tempfile
from pathlib import Path
from backend.build.catalog import build, package, TARGET
folder = Path(tempfile.mkdtemp(dir="export"))
build(folder, csv=Path(sys.argv[1]), limit=TARGET)
package(folder, Path("cinewatch_catalog.zip"), expected=TARGET)
'''
archive = workspace / "cinewatch_catalog.zip"
ready = False
subprocess.run([sys.executable, "-u", "-c", script, str(source.resolve())], cwd=workspace, check=True)
ready = True
print(f"Build and verification took {(perf_counter()-build_started)/60:.2f} min")
print(f"Total before download: {(perf_counter()-started)/60:.2f} min")
""")
cell("""
## 4. Download the verified catalog

Extract **cinewatch_catalog.zip** into **backend/res/**. Replace all four generated files
together and restart FastAPI. The original pickle files can stay untouched.
Run the evaluation and rebuild the frontend to refresh the benchmark. Check
**/health/catalog** for **rows = verified = 100000**. Keep a backup for rollback.
""", "markdown")
cell("""
if not ready:
    raise RuntimeError("Complete the build and verification cell first.")
files.download(str(archive))
""")
Path(__file__).with_name("refresh_movies_colab.ipynb").write_text(json.dumps(dict(
    cells=cells, nbformat=4, nbformat_minor=5,
    metadata=dict(kernelspec=dict(name="python3", display_name="Python 3"))),
    indent=1, ensure_ascii=False), encoding="utf8")
