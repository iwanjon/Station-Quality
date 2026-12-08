"""Cron job: refreshes the accelerometer flag of the stations in RANGE through history_app.

    python station_update_accelero.py --config <env file with RANGE=start:end>

Exits with status 1 when the station list cannot be read or any station failed.
"""
import argparse
import logging
import os
import sys

import __main__
from dotenv import load_dotenv

from cron_helpers import fetch_stations, put_each
from external_logger import register_global_exception_handler, setup_logger

setup_logger(name="auto_update_history", log_file="cron_auto_update_history.log")

log = logging.getLogger("auto_update_history")
load_dotenv()
register_global_exception_handler(log)

GET_STATIONS_PATH = os.getenv("GET_STATIONS_PATH")
UPDATE_ACCELERO_STATION_PATH = os.getenv("UPDATE_ACCELERO_STATION_PATH")


def run_app():
    """Returns the number of failures, or None when nothing could be done."""
    log.info(__main__.__file__)

    parser = argparse.ArgumentParser(description="Process some configuration.")
    parser.add_argument('--config', type=str, help='Path to the configuration file', required=True)
    args = parser.parse_args()

    if os.path.exists(args.config):
        load_dotenv(dotenv_path=args.config)
        print(f"Loaded environment variables from: {args.config}")
    else:
        log.error(f"The configuration file {args.config} was not found!")
        return None

    RANGE = os.getenv('RANGE')
    if not RANGE:
        log.error("RANGE is not set! in env")
        return None
    log.info(f"RANGE: {RANGE}")
    start, end = map(int, RANGE.split(":"))

    log.info("start request")
    stations = fetch_stations(log, GET_STATIONS_PATH)
    if stations is None:
        return None
    return put_each(log, stations[slice(start, end)], UPDATE_ACCELERO_STATION_PATH, "update accelero")


if __name__ == "__main__":
    failures = run_app()
    log.info("finish runing this script")
    log.info(__main__.__file__)
    sys.exit(0 if failures == 0 else 1)
