"""Extract one BMTC route from the GTFS feed into a small JSON file the app ships with.

The full BMTC GTFS feed (github.com/Vonter/bmtc-gtfs) is ~90 MB zipped, so the app never
downloads it at startup. Run this once, commit the output, and the app works offline.

Usage:
    python scripts/extract_route.py path/to/bmtc.zip 500-D data/route_500D.json
"""

import csv
import io
import json
import sys
import zipfile
from collections import Counter, defaultdict


def read_csv(zf: zipfile.ZipFile, name: str):
    with zf.open(name) as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"))


def to_seconds(hms: str) -> int:
    h, m, s = (int(x) for x in hms.split(":"))
    return h * 3600 + m * 60 + s


def extract(zip_path: str, short_name: str) -> dict:
    zf = zipfile.ZipFile(zip_path)

    route = next(
        r for r in read_csv(zf, "routes.txt") if r["route_short_name"].strip() == short_name
    )
    trips = [t for t in read_csv(zf, "trips.txt") if t["route_id"] == route["route_id"]]

    # One representative trip per direction, plus a count of daily trips for headway.
    per_direction = {}
    trip_counts = Counter()
    for t in trips:
        per_direction.setdefault(t["direction_id"], t)
        trip_counts[t["direction_id"]] += 1

    wanted = {t["trip_id"] for t in per_direction.values()}
    stop_times = defaultdict(list)
    for row in read_csv(zf, "stop_times.txt"):
        if row["trip_id"] in wanted:
            stop_times[row["trip_id"]].append(row)

    stops = {s["stop_id"]: s for s in read_csv(zf, "stops.txt")}
    kannada = {
        r["record_id"]: r["translation"]
        for r in read_csv(zf, "translations.txt")
        if r["table_name"] == "stops" and r["language"] == "kn"
    }

    directions = []
    for direction_id, trip in sorted(per_direction.items()):
        rows = sorted(stop_times[trip["trip_id"]], key=lambda r: int(r["stop_sequence"]))
        start = to_seconds(rows[0]["arrival_time"])
        directions.append(
            {
                "direction_id": direction_id,
                "headsign": trip["trip_headsign"],
                "daily_trips": trip_counts[direction_id],
                "stops": [
                    {
                        "id": r["stop_id"],
                        "name": stops[r["stop_id"]]["stop_name"],
                        "name_kn": kannada.get(r["stop_id"], ""),
                        "lat": float(stops[r["stop_id"]]["stop_lat"]),
                        "lon": float(stops[r["stop_id"]]["stop_lon"]),
                        "offset_s": to_seconds(r["arrival_time"]) - start,
                    }
                    for r in rows
                ],
            }
        )

    return {
        "route": route["route_short_name"],
        "long_name": route["route_long_name"],
        "source": "BMTC GTFS (unofficial, github.com/Vonter/bmtc-gtfs). Timetables are approximate.",
        "directions": directions,
    }


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    data = extract(sys.argv[1], sys.argv[2])
    with open(sys.argv[3], "w", encoding="utf-8") as out:
        json.dump(data, out, ensure_ascii=False, indent=1)
    print(f"Wrote {sys.argv[3]}: {sum(len(d['stops']) for d in data['directions'])} stops")
