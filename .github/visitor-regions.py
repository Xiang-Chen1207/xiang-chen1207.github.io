"""Read LibreCounter aggregates without sending any tracking events."""

import json
import re
import sys
import time
from collections import Counter
from datetime import date, datetime, timezone
from urllib.request import Request, urlopen

SITE = "xiang-chen1207.github.io"
START = date(2026, 12, 27)


def summarize(stats):
    total = stats.get("total")
    if type(total) is not int or total < 0:
        raise ValueError("Invalid site total")
    regions = Counter()
    countries = stats.get("byCountry", {})
    if not isinstance(countries, dict):
        raise ValueError("Invalid country totals")
    for code, count in countries.items():
        if not re.fullmatch(r"[A-Z]{2}", code) or code in {"XX", "ZZ"}:
            continue
        if type(count) is not int or count < 0 or count > total:
            raise ValueError("Invalid regional count")
        regions["CN" if code in {"HK", "MO", "TW"} else code] += count
    if sum(regions.values()) > total:
        raise ValueError("Region counts exceed the site total")
    places = [
        {"code": code, "count": count}
        for code, count in sorted(regions.items(), key=lambda pair: (-pair[1], pair[0]))
        if count >= 3
    ]
    return {"since": START.isoformat(), "places": places}


def read_map():
    days = max(1, (datetime.now(timezone.utc).date() - START).days + 1)
    url = f"https://librecounter.org/{SITE}/siteStats?days={days}"
    req = Request(url, headers={"Accept": "application/json", "User-Agent": f"{SITE} map refresh"})
    for attempt in range(3):
        try:
            with urlopen(req, timeout=20) as response:
                if response.status != 200:
                    raise ValueError("Statistics unavailable")
                return summarize(json.loads(response.read(2_000_000)))
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(5 * (attempt + 1))


if __name__ == "__main__":
    json.dump(read_map(), sys.stdout, indent=2)
    print()
