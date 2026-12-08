"""Steps shared by the cron scripts that call the running services for each station.

Settings, read from .env or the --config file when a request is made:

- CRON_REQUEST_TIMEOUT: seconds to wait for each answer (default 300). Without a limit, a hung
  service kept a run waiting forever and the next cron run started on top of it.
- CRON_STATION_STATUSES: comma-separated station statuses to process (default "aktif"); "all"
  processes every station, including "nonaktif" and "dismantled".
"""
import os

import requests

DEFAULT_TIMEOUT = 300
DEFAULT_STATUSES = "aktif"


def request_timeout():
    """CRON_REQUEST_TIMEOUT in seconds; a missing or unusable value gives the default."""
    try:
        value = float(os.getenv("CRON_REQUEST_TIMEOUT") or DEFAULT_TIMEOUT)
    except ValueError:
        return DEFAULT_TIMEOUT
    return value if value > 0 else DEFAULT_TIMEOUT


def wanted_statuses():
    """The statuses named by CRON_STATION_STATUSES, or None for every station."""
    raw = (os.getenv("CRON_STATION_STATUSES") or DEFAULT_STATUSES).strip().lower()
    if raw == "all":
        return None
    return {part.strip() for part in raw.split(",") if part.strip()} or {DEFAULT_STATUSES}


def fetch_stations(log, url):
    """The stations to process from the server, or None (with the reason logged) when it cannot be used.

    Keeps only the statuses in CRON_STATION_STATUSES, before any RANGE is applied.
    """
    try:
        response = requests.get(url, timeout=request_timeout())
        response.raise_for_status()
        stations = response.json()
    except Exception:
        log.exception("could not read the station list from %s", url)
        return None
    if not isinstance(stations, list):
        log.error("the station list from %s is not a list: %s", url, str(stations)[:300])
        return None
    if not stations:
        log.error("number station is zero")
        return None

    statuses = wanted_statuses()
    if statuses is None:
        return stations
    kept = [s for s in stations if str(s.get("status") or "").strip().lower() in statuses]
    log.info("%d of %d stations have status %s (CRON_STATION_STATUSES)",
             len(kept), len(stations), ", ".join(sorted(statuses)))
    if not kept:
        log.error("no station has status %s", ", ".join(sorted(statuses)))
        return None
    return kept


def put_each(log, stations, url_template, label):
    """Sends PUT url_template.format(code) for each station and checks every answer.

    Logs each failure with its status and reason, then a summary. Returns the number of failures.
    """
    failed = []
    timeout = request_timeout()
    for number, station in enumerate(stations, start=1):
        code = station.get("kode_stasiun")
        log.info("%s: number %d of %d, code %s, network %s, status %s, lokasi %s", label, number, len(stations),
                 code, station.get("net"), station.get("status"), station.get("lokasi"))
        try:
            response = requests.put(url_template.format(code), timeout=timeout)
        except requests.exceptions.Timeout:
            log.error("%s %s: no answer within %s s (CRON_REQUEST_TIMEOUT)", label, code, timeout)
            failed.append(code)
            continue
        except Exception:
            log.exception("%s %s: the request failed", label, code)
            failed.append(code)
            continue
        if response.ok:
            log.info("%s %s: %s %s", label, code, response.status_code, response.text[:200])
        else:
            log.error("%s %s: status %s: %s", label, code, response.status_code, response.text[:300])
            failed.append(code)

    summary = f"{label} finished: {len(stations) - len(failed)} succeeded, {len(failed)} failed"
    if failed:
        log.error("%s: %s", summary, ", ".join(str(code) for code in failed))
    else:
        log.info(summary)
    return len(failed)
