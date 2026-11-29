import csv
import gzip
import io
import json
import sys
import unicodedata
import zipfile
from collections import defaultdict
from pathlib import Path


DISTRICTS = {"마포구", "성북구", "동대문구", "종로구", "중구"}
OUTPUT = Path(__file__).resolve().parents[1] / "data" / "semas-destinations.json.gz"


def search_key(name):
    return "".join(char for char in unicodedata.normalize("NFKC", name).lower() if char.isalnum())


def index_businesses(rows):
    by_name = defaultdict(set)
    for row in rows:
        if row["시군구명"] not in DISTRICTS:
            continue
        name = row["상호명"].strip()
        branch = row["지점명"].strip()
        address = row["도로명주소"].strip() or row["지번주소"].strip()
        key = search_key(name)
        if not key or not address:
            continue
        try:
            lat, lng = float(row["위도"]), float(row["경도"])
        except ValueError:
            continue
        if not (37.41 <= lat <= 37.71 and 126.76 <= lng <= 127.19):
            continue

        branch_key = search_key(branch)
        full_name = f"{name} {branch}" if branch_key and not key.endswith(branch_key) else name
        entry = (full_name, address, row["상권업종소분류명"].strip(), round(lat, 6), round(lng, 6))
        by_name[key].add(entry)
        by_name[search_key(full_name)].add(entry)
    return {key: sorted(entries) for key, entries in by_name.items()}


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python scripts/import-semas-destinations.py <SEMAS ZIP>")
    with zipfile.ZipFile(sys.argv[1]) as archive:
        [seoul_csv] = [name for name in archive.namelist() if "_서울_" in name and name.endswith(".csv")]
        with archive.open(seoul_csv) as source:
            rows = csv.DictReader(io.TextIOWrapper(source, encoding="utf-8-sig", newline=""))
            places = index_businesses(rows)

    data = json.dumps(places, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    OUTPUT.write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    print(f"{seoul_csv}: {len(places):,} name keys, {OUTPUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
