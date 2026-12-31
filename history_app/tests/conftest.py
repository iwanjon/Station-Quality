"""Test setup: a temporary SQLite database and a stand-in for the metadata server at INV_URL.

Nothing here reaches MySQL or the network. Run from history_app/:

    conda activate py313
    python -m pytest tests
"""
import copy
import io
import os
import re
import sys
import tempfile
from pathlib import Path

import pytest
import requests

APP_DIR = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix="history_app_tests_"))
INV_URL = "http://inventory.test/inventory/IA.{station_code}.xml"

# Settings are read when the app is imported, so they are set first. Environment values win over .env.
os.environ["SQLALCHEMY_DATABASE_URL"] = f"sqlite:///{(TMP / 'test.db').as_posix()}"
os.environ["INV_URL"] = INV_URL
os.environ["LOG_FILE_PATH"] = str(TMP / "logs" / "app.log")
os.chdir(APP_DIR)  # the app mounts static/ relative to the working directory
sys.path.insert(0, str(APP_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from obspy import UTCDateTime, read_inventory  # noqa: E402
from obspy.core.inventory import Channel, Inventory, Network, Station  # noqa: E402
from obspy.core.inventory.util import Equipment  # noqa: E402
from obspy.core.util.obspy_types import ComplexWithUncertainties  # noqa: E402

import core.save_to_db as core  # noqa: E402
import routers.stasiun_history as history_router  # noqa: E402
from databases.database import Base, SessionLocal, engine  # noqa: E402
from main import app  # noqa: E402
from models.models import MetadataXMLPath, Stasiun  # noqa: E402

assert engine.url.drivername == "sqlite", "tests must not run against a real database"

# A real response from ObsPy's sample inventory.
RESPONSE = read_inventory().select(network="BW", station="RJOB", channel="EHZ")[0][0][0].response


def channel(code="SHZ", start="2020-01-01T00:00:00", end=None, location="", sensor="Nanometrics", response=True,
            rate=100, gain=None, unit=None, pole=None, model=None, logger="Centaur", logger_model=None):
    """Description of one channel for the fake service.

    gain, unit and pole replace the overall sensitivity, its input unit and the first pole of the sample response.
    sensor/model and logger/logger_model are the manufacturer and model of the sensor and the data logger.
    """
    return dict(code=code, start=start, end=end, location=location, sensor=sensor, response=response,
                rate=rate, gain=gain, unit=unit, pole=pole, model=model, logger=logger, logger_model=logger_model)


def response_of(c):
    if not c["response"]:
        return None
    response = copy.deepcopy(RESPONSE)
    if c["gain"] is not None:
        response.instrument_sensitivity.value = c["gain"]
    if c["unit"] is not None:
        response.instrument_sensitivity.input_units = c["unit"]
    if c["pole"] is not None:
        response.response_stages[0].poles[0] = ComplexWithUncertainties(c["pole"])
    return response


class FakeMetadata:
    """The metadata server at INV_URL: one file per station. Tests change its fields."""

    def __init__(self):
        self.reset()

    def reset(self):
        self.channels = [channel()]
        self.down = False      # connection fails
        self.unknown = False   # unknown station: redirect to the dashboard, as the BMKG server does
        self.html = False      # answers 200 with an HTML page
        self.file = None       # bytes sent as they are (for example an SC3ML file) instead of StationXML
        self.latitude, self.longitude, self.elevation = -1.5, 120.25, 10.0
        self.requests = []     # (url, timeout, allow_redirects)

    def inventory(self, network, station):
        channels = [
            Channel(c["code"], c["location"], latitude=fake_or(self.latitude), longitude=fake_or(self.longitude),
                    elevation=fake_or(self.elevation), depth=0, sample_rate=c["rate"],
                    start_date=UTCDateTime(c["start"]), end_date=UTCDateTime(c["end"]) if c["end"] else None,
                    sensor=Equipment(manufacturer=c["sensor"], model=c["model"],
                                     resource_id="Sensor/20260311040821.42196.13"),
                    data_logger=Equipment(manufacturer=c["logger"], model=c["logger_model"],
                                          resource_id="Datalogger/20210812124112.707195.6"),
                    response=response_of(c))
            for c in self.channels
        ]
        sta = Station(station, fake_or(self.latitude), fake_or(self.longitude), fake_or(self.elevation), channels=channels)
        return Inventory([Network(network, [sta])], source="fake")

    def get(self, url, timeout=None, allow_redirects=True):
        self.requests.append((url, timeout, allow_redirects))
        if self.down:
            raise requests.ConnectionError("connection refused")
        if self.unknown:
            return FakeResponse(302, b"", headers={"location": "http://inventory.test/dashboard/"})
        if self.file is not None:
            return FakeResponse(200, self.file)
        if self.html:
            return FakeResponse(200, b"<!doctype html><html><body>dashboard</body></html>")
        network, station = url.rsplit("/", 1)[1].removesuffix(".xml").split(".")[-2:]
        body = io.BytesIO()
        self.inventory(network, station).write(body, format="STATIONXML")
        written = body.getvalue()
        if self.elevation is None:  # metadata that leaves the elevation out
            written = re.sub(rb"<Elevation[^>]*>[^<]*</Elevation>", b"", written)
        return FakeResponse(200, written)


def fake_or(value):
    return 0 if value is None else value


class FakeResponse(requests.Response):
    def __init__(self, status, content, headers=None):
        super().__init__()
        self.status_code, self._content = status, content
        self.headers.update(headers or {})


@pytest.fixture
def metadata(monkeypatch):
    fake = FakeMetadata()
    monkeypatch.setattr(core.requests, "get", fake.get)
    monkeypatch.setattr(core, "STATIC_FOLDER", str(TMP / "response"))
    monkeypatch.setattr(core.settings, "INV_TIMEOUT", 30)
    monkeypatch.setattr(core.settings, "INV_RETRIES", 1)
    monkeypatch.setattr(core.settings, "INV_RETRY_DELAY", 0)
    os.makedirs(TMP / "response", exist_ok=True)

    def refuse(*args, **kwargs):  # the real one empties history_app/static
        raise AssertionError("the INV_URL renewal must not run in these tests")

    monkeypatch.setattr(history_router, "clear_static_images_only", refuse)
    return fake


@pytest.fixture
def db():
    """A fresh schema with two stations and the stored INV_URL matching the setting."""
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    session = SessionLocal()
    session.add_all([
        Stasiun(stasiun_id=1, kode_stasiun="AAI", net="IA", status="aktif", lintang=1.0, bujur=2.0, elevasi=3.0),
        Stasiun(stasiun_id=2, kode_stasiun="KAPI", net="II", status="dismantled", tipe_shelter="borehole",
                lintang=4.0, bujur=5.0, elevasi=6.0, accelerometer="installed"),
        MetadataXMLPath(path=INV_URL),
    ])
    session.commit()
    yield session
    session.close()


@pytest.fixture
def client(db, metadata):
    with TestClient(app) as test_client:
        yield test_client
