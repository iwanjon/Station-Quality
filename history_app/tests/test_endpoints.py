"""The update endpoints against a fake metadata service and a temporary database."""
import inspect
from datetime import datetime

from conftest import channel
from main import app
from models.models import Stasiun, StasiunHistory
from routers.stasiun_history import to_db_datetime


def rows(db, stasiun_id=1):
    db.expire_all()
    return db.query(StasiunHistory).filter_by(stasiun_id=stasiun_id).order_by(StasiunHistory.history_id).all()


def update(client, code="AAI"):
    return client.put(f"/stasiun_history/{code}")


# ---------------------------------------------------------------- history


def test_to_db_datetime_rounds_like_mysql():
    assert to_db_datetime(datetime(2020, 1, 1, 0, 0, 0, 499999)) == datetime(2020, 1, 1)
    assert to_db_datetime(datetime(2020, 1, 1, 0, 0, 0, 500000)) == datetime(2020, 1, 1, 0, 0, 1)
    assert to_db_datetime(None) is None


def test_repeated_updates_add_no_duplicates(client, db, metadata):
    for fraction in [".000", ".060", ".300", ".499", ".500", ".900"]:
        metadata.channels = [channel(start=f"2020-01-01T00:00:00{fraction}")]
        for _ in range(3):
            assert update(client).status_code == 204
        saved = rows(db)
        assert len(saved) == 1, fraction
        assert saved[0].start_date.microsecond == 0


def test_saved_values(client, db, metadata):
    metadata.channels = [channel(end="2024-05-01T12:00:00.700"), channel(code="HNZ")]
    assert update(client).status_code == 204
    closed, active = rows(db)
    assert (closed.channel, closed.status, closed.end_date) == ("SHZ", 0, datetime(2024, 5, 1, 12, 0, 1))
    assert (active.channel, active.status, active.end_date) == ("HNZ", 1, None)
    assert active.sensor_name == "Nanometrics" and active.total_gain > 0
    assert active.response_path.startswith("static/public/response/AAI_HNZ_")


def test_a_zero_stage_gain_falls_back_to_the_sensitivity(client, db, metadata, monkeypatch):
    import copy
    import conftest
    broken = copy.deepcopy(conftest.RESPONSE)
    broken.response_stages[0].stage_gain = 0
    monkeypatch.setattr(conftest, "RESPONSE", broken)
    assert update(client).status_code == 204
    (row,) = rows(db)
    assert abs(row.total_gain - broken.instrument_sensitivity.value) <= 1
    assert row.response_path is None  # ObsPy cannot plot a response with a zero stage


def test_a_future_end_date_is_still_in_use(client, db, metadata):
    metadata.channels = [channel(end="2999-01-01T00:00:00"), channel(code="HNZ", end="2000-01-01T00:00:00")]
    assert update(client).status_code == 204
    planned, ended = rows(db)
    assert (planned.status, ended.status) == (1, 0)
    metadata.channels = [channel(code="HNZ", end="2999-01-01T00:00:00")]
    assert client.put("/stations/status/accelero/KAPI").json()["status"] == "installed"


def test_rows_no_longer_in_the_metadata_are_removed(client, db, metadata):
    db.add_all([StasiunHistory(stasiun_id=1, channel="SHZ", location_code="", sensor_name="Nanometrics",
                               digitizer_name="Centaur", start_date=datetime(2020, 1, 1)) for _ in range(3)])
    db.add(StasiunHistory(stasiun_id=2, channel="SHZ", sensor_name="other station"))
    db.commit()

    metadata.channels = [channel(sensor="Wrong")]
    update(client)
    metadata.channels = [channel(sensor="Right"), channel(code="BHZ")]
    update(client)
    assert [(r.channel, r.sensor_name) for r in rows(db)] == [("SHZ", "Right"), ("BHZ", "Nanometrics")]
    metadata.channels = [channel(code="BHZ")]
    update(client)
    assert [r.channel for r in rows(db)] == ["BHZ"]
    assert len(rows(db, stasiun_id=2)) == 1  # other stations are untouched


def test_location_codes_are_kept_apart(client, db, metadata):
    metadata.channels = [channel(location="00"), channel(location="10")]
    update(client)
    update(client)
    assert sorted(r.location_code for r in rows(db)) == ["00", "10"]


def test_a_channel_without_response_does_not_stop_the_station(client, db, metadata):
    metadata.channels = [channel(), channel(code="LOG", response=False)]
    assert update(client).status_code == 204
    log = next(r for r in rows(db) if r.channel == "LOG")
    assert (log.total_gain, log.response_path) == (None, None)
    assert len(rows(db)) == 2


def test_service_down_answers_502_and_keeps_rows(client, db, metadata):
    update(client)
    metadata.down = True
    res = update(client)
    assert res.status_code == 502
    assert "metadata service unavailable" in res.json()["detail"]
    assert len(rows(db)) == 1


def test_unknown_station_in_metadata_answers_400(client, db, metadata):
    update(client)
    metadata.unknown = True  # the server redirects to its dashboard
    assert update(client).status_code == 400
    assert len(rows(db)) == 1
    assert client.put("/stasiun_history/NOPE").status_code == 404


def test_a_page_that_is_not_metadata_answers_502(client, db, metadata):
    update(client)
    metadata.html = True
    res = update(client)
    assert res.status_code == 502 and "readable metadata file" in res.json()["detail"]
    assert len(rows(db)) == 1


def test_the_file_comes_from_inv_url_in_the_station_network(client, db, metadata):
    from conftest import INV_URL
    from models.models import MetadataXMLPath
    update(client)
    update(client, "KAPI")
    assert metadata.requests == [
        ("http://inventory.test/inventory/IA.AAI.xml", 30, False),
        ("http://inventory.test/inventory/II.KAPI.xml", 30, False),  # redirects are not followed
    ]
    db.expire_all()
    assert [r.path for r in db.query(MetadataXMLPath)] == [INV_URL]  # INV_URL itself is unchanged


def test_a_failing_server_is_tried_again(client, db, metadata, monkeypatch):
    import core.save_to_db as core
    monkeypatch.setattr(core.settings, "INV_RETRIES", 2)
    metadata.down = True
    assert update(client).status_code == 502
    assert len(metadata.requests) == 3  # one try and two retries


# ---------------------------------------------------------------- location and accelerometer


def station(db, code):
    db.expire_all()
    return db.query(Stasiun).filter_by(kode_stasiun=code).one()


def test_location_update_answers_for_any_stored_values(client, db, metadata):
    res = client.put("/stasiun_location/KAPI")  # dismantled, shelter "borehole"
    assert res.status_code == 200
    assert res.json()["status"] == "dismantled"
    assert (station(db, "KAPI").lintang, station(db, "KAPI").bujur) == (-1.5, 120.25)


def test_location_update_keeps_values_the_metadata_leaves_out(client, db, metadata):
    metadata.elevation = None
    client.put("/stasiun_location/AAI")
    assert station(db, "AAI").elevasi == 3.0
    assert client.put("/stasiun_location/NOPE").status_code == 404


def test_accelerometer_flag(client, db, metadata):
    metadata.channels = [channel(code="HNZ", end="2021-01-01T00:00:00")]
    assert client.put("/stations/status/accelero/KAPI").json()["status"] == "not installed"
    assert station(db, "KAPI").accelerometer == "not_installed"
    metadata.channels = [channel(code="HNZ")]
    assert client.put("/stations/status/accelero/KAPI").json()["status"] == "installed"
    metadata.down = True
    assert client.put("/stations/status/accelero/KAPI").status_code == 502
    assert client.put("/stations/status/accelero/NOPE").json()["status"] == "not processed"


def test_slmon_update_keeps_digitizer_and_sensors(client, db):
    row = {"ip_address": "10.1.2.3", "network": "IA", "station_code": "AAI", "location_code": "00",
           "channel_group": "SH", "channel_type": "Z", "latitude": -6.1, "longitude": 106.5, "stage": "x",
           "datalogger": "Centaur-2019", "sensor_bb": "STS-2.5", "sensor_acc": "Titan"}
    res = client.put("/stations/process", json=[row, {**row, "station_code": "NOPE"}])
    assert (res.json()["processed_count"], res.json()["failed_count"]) == (1, 1)
    saved = station(db, "AAI")
    assert (saved.digitizer_komunikasi, saved.sensor_broadband, saved.sensor_accelerometer) == \
        ("Centaur-2019", "STS-2.5", "Titan")


# ---------------------------------------------------------------- freezing


def test_endpoints_that_wait_on_the_service_or_database_run_in_threads():
    """An async endpoint that blocks stops the whole worker; plain functions run in a thread pool."""
    blocking = [route.endpoint for route in app.routes
                if getattr(route, "methods", None) and route.endpoint.__module__.startswith("routers.")]
    assert blocking, "no routes found"
    for endpoint in blocking:
        assert not inspect.iscoroutinefunction(endpoint), endpoint.__name__
