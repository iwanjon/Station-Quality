"""The update endpoints against a fake metadata service and a temporary database."""
import inspect
from datetime import datetime

import pytest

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


# A real change of the metadata puts the station in the dashboard's "Recent updates" (stasiun.updated_at).
OLD = datetime(2020, 1, 1)
OPEN = dict(code="BHZ", gain=480999760, unit="M/S", rate=20)
CLOSED = dict(code="BHZ", start="2015-01-01T00:00:00", end="2019-01-01T00:00:00", gain=300000000)
HNZ = dict(code="HNZ", gain=400000, unit="M/S**2", rate=100)


def marked(db, stasiun_id=1):
    db.expire_all()
    return db.get(Stasiun, stasiun_id).updated_at != OLD


def update_after_stored(client, db, metadata, before, after):
    """Store `before`, make every station old, then update with `after`."""
    metadata.channels = [channel(**c) for c in before]
    assert update(client).status_code == 204
    db.query(Stasiun).update({Stasiun.updated_at: OLD})
    db.commit()
    metadata.channels = [channel(**c) for c in after]
    return update(client)


@pytest.mark.parametrize("name, after", [
    ("in-use gain", [{**OPEN, "gain": 481000000}, CLOSED, HNZ]),
    ("in-use input unit", [{**OPEN, "unit": "M"}, CLOSED, HNZ]),
    ("in-use sampling rate", [{**OPEN, "rate": 40}, CLOSED, HNZ]),
    ("in-use PAZ", [{**OPEN, "pole": complex(-4.5, 4.5)}, CLOSED, HNZ]),
    ("accelerometer gain", [OPEN, CLOSED, {**HNZ, "gain": 410000}]),
    ("closed row gain", [OPEN, {**CLOSED, "gain": 310000000}, HNZ]),
    ("end date: instrument removed", [{**OPEN, "end": "2026-12-01T00:00:00"}, CLOSED, HNZ]),
    ("sensor replaced", [{**OPEN, "end": "2026-12-01T00:00:00"},
                         {**OPEN, "start": "2026-12-01T00:00:00", "sensor": "Guralp"}, CLOSED, HNZ]),
    ("sensor name", [{**OPEN, "sensor": "Guralp"}, CLOSED, HNZ]),
    ("location code", [{**OPEN, "location": "00"}, CLOSED, HNZ]),
    ("start date", [{**OPEN, "start": "2020-06-01T00:00:00"}, CLOSED, HNZ]),
    ("channel added", [OPEN, CLOSED, HNZ, dict(code="HNE")]),
    ("channel removed", [OPEN, CLOSED]),
])
def test_a_real_metadata_change_lists_the_station_in_recent_updates(client, db, metadata, name, after):
    assert update_after_stored(client, db, metadata, [OPEN, CLOSED, HNZ], after).status_code == 204
    assert marked(db), name
    assert not marked(db, stasiun_id=2)  # other stations stay where they were


@pytest.mark.parametrize("name, after", [
    ("the same metadata", [OPEN, CLOSED, HNZ]),
    ("the same channels in another order (new image names)", [HNZ, CLOSED, OPEN]),
])
def test_writing_the_same_values_again_does_not(client, db, metadata, name, after):
    assert update_after_stored(client, db, metadata, [OPEN, CLOSED, HNZ], after).status_code == 204
    assert not marked(db), name


def test_rows_saved_before_location_codes_existed_are_kept(client, db, metadata):
    metadata.channels = [channel(**OPEN), channel(**HNZ, location="00")]
    update(client)
    db.query(StasiunHistory).filter_by(location_code="").update({StasiunHistory.location_code: None})
    db.query(Stasiun).update({Stasiun.updated_at: OLD})
    db.commit()
    ids = [r.history_id for r in rows(db)]
    assert update(client).status_code == 204
    assert [r.history_id for r in rows(db)] == ids  # matched, not replaced
    assert [r.location_code for r in rows(db)] == ["", "00"]
    assert not marked(db)


def test_a_failed_update_does_not(client, db, metadata):
    metadata.channels = [channel(**OPEN)]
    update(client)
    db.query(Stasiun).update({Stasiun.updated_at: OLD})
    db.commit()
    metadata.down = True
    assert update(client).status_code == 502
    assert not marked(db)


def test_same_value_tolerates_what_the_columns_round():
    from routers.stasiun_history import same_value
    assert same_value(480999760, 480999760.4, rel_tol=0, abs_tol=0.5)  # BIGINT rounds the gain
    assert not same_value(480999760, 481000000, rel_tol=0, abs_tol=0.5)
    assert same_value(0.1000000015, 0.1, rel_tol=1e-6)  # FLOAT keeps about 7 digits
    assert not same_value(20.0, 40.0, rel_tol=1e-6)
    assert same_value({"poles": [{"re": -4.444, "im": 4.444}]}, {"poles": [{"re": -4.444, "im": 4.444}]})
    assert not same_value({"poles": [1, 2]}, {"poles": [1, 2, 3]})
    assert same_value(None, None) and not same_value(None, 0)


# ---------------------------------------------------------------- sensor and digitizer names


def test_names_are_maker_and_model(client, db, metadata):
    metadata.channels = [
        channel(sensor="Nanometrics", model="Trillium 120 Horizon", logger="Nanometrics", logger_model="Centaur"),
        channel(code="HNZ", sensor="Nanometrics", model="Titan Accelerometer", logger="Quanterra"),
    ]
    assert update(client).status_code == 204
    seismometer, accelerometer = rows(db)
    assert (seismometer.sensor_name, seismometer.digitizer_name) == ("Nanometrics Trillium 120 Horizon", "Nanometrics Centaur")
    assert (accelerometer.sensor_name, accelerometer.digitizer_name) == ("Nanometrics Titan Accelerometer", "Quanterra")


def test_unknown_instruments_are_saved_empty_never_as_internal_ids(client, db, metadata):
    # BATI's file: no manufacturer, model "Unavailable", only SeisComP ids (the fake sets them on every channel)
    metadata.channels = [channel(code="BHZ", sensor=None, model="Unavailable", logger=None)]
    assert update(client).status_code == 204
    (row,) = rows(db)
    assert (row.sensor_name, row.digitizer_name) == ("", "")
    assert update(client).status_code == 204  # and the empty names still find the row again
    assert [r.history_id for r in rows(db)] == [row.history_id]


def test_instrument_name():
    from core.save_to_db import instrument_name
    assert instrument_name({"manufacturer": "Streckeisen", "model": "STS-2.5"}) == "Streckeisen STS-2.5"
    assert instrument_name({"manufacturer": "Guralp", "model": "Guralp CMG-3T"}) == "Guralp CMG-3T"  # no repeat
    assert instrument_name({"manufacturer": "Quanterra", "model": None}) == "Quanterra"
    assert instrument_name({"vendor": "Nanometrics", "type": "Centaur"}) == "Nanometrics Centaur"
    assert instrument_name({"model": " unavailable ", "resource_id": "Sensor/2026"}) == ""
    assert instrument_name({}) == ""


def test_image_file_names_hold_letters_and_digits_only(client, db, metadata):
    metadata.channels = [channel(code="HNZ", sensor="Kinemetrics", model="Episensor (ES-T, ES-U2) #1 + 50%?")]
    update(client)
    (row,) = rows(db)
    name = row.response_path.rsplit("/", 1)[1]
    assert name.startswith("AAI_HNZ_KinemetricsEpisensorESTESU21") and name.endswith(".jpg")
    assert set(name.removesuffix(".jpg")) <= set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_")


def image_file(row):
    from conftest import TMP
    return TMP / "response" / row.response_path.rsplit("/", 1)[1]


def test_images_no_row_uses_any_more_are_deleted(client, db, metadata):
    metadata.channels = [channel(), channel(code="HNZ")]
    update(client)
    old = [image_file(r) for r in rows(db)]
    assert all(f.exists() for f in old)

    metadata.channels = [channel(model="STS-2.5")]  # SHZ renamed (new row, new image), HNZ removed
    update(client)
    (new_shz,) = rows(db)
    assert not any(f.exists() for f in old)
    assert image_file(new_shz).exists()

    update(client)  # nothing changed: the image stays
    assert image_file(new_shz).exists()


def test_the_new_names_replace_rows_saved_with_the_maker_only(client, db, metadata):
    """What the first update after this change does to rows saved by the old version."""
    db.add(StasiunHistory(stasiun_id=1, channel="SHZ", location_code="", sensor_name="Nanometrics",
                          digitizer_name="Centaur", start_date=datetime(2020, 1, 1)))
    db.commit()
    metadata.channels = [channel(model="Trillium 120 Horizon")]
    assert update(client).status_code == 204
    assert [r.sensor_name for r in rows(db)] == ["Nanometrics Trillium 120 Horizon"]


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
