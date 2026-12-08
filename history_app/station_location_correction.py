"""Cron job: refreshes the coordinates of every station through history_app.

    python station_location_correction.py

Exits with status 1 when the station list cannot be read or any station failed.
"""
import logging
import os
import sys

import __main__
from dotenv import load_dotenv

from cron_helpers import fetch_stations, put_each
from external_logger import register_global_exception_handler, setup_logger

setup_logger(name="auto_update_history", log_file="app.log")

log = logging.getLogger("auto_update_history")
load_dotenv()
register_global_exception_handler(log)

GET_STATIONS_PATH = os.getenv("GET_STATIONS_PATH")
UPDATE_LOCATION_STATION_PATH = os.getenv("UPDATE_LOCATION_STATION_PATH")


def run_app():
    """Returns the number of failures, or None when nothing could be done."""
    log.info(__main__.__file__)
    log.info("start request GET stations")
    stations = fetch_stations(log, GET_STATIONS_PATH)
    if stations is None:
        return None
    return put_each(log, stations, UPDATE_LOCATION_STATION_PATH, "update location")


if __name__ == "__main__":
    failures = run_app()
    log.info("finish runing this script")
    log.info(__main__.__file__)
    sys.exit(0 if failures == 0 else 1)
