"""Metadata downloads (SC3ML as sent, FDSN StationXML converted) against the fake metadata service."""
import io
from pathlib import Path

import obspy
import pytest
from obspy import read_inventory

from core.save_to_db import metadata_format

# A real SC3ML file with responses, shipped with ObsPy's tests.
SC3ML_SAMPLE = Path(obspy.__file__).parent / "io" / "seiscomp" / "tests" / "data" / "EB_response_sc3ml"
needs_sample = pytest.mark.skipif(not SC3ML_SAMPLE.exists(), reason="ObsPy test data not installed")


def download(client, file_format, code="AAI"):
    return client.get(f"/stasiun_metadata/{code}/{file_format}")


@needs_sample
def test_sc3ml_is_the_file_as_sent(client, metadata):
    metadata.file = SC3ML_SAMPLE.read_bytes()
    res = download(client, "sc3ml")
    assert res.status_code == 200
    assert res.content == metadata.file
    assert res.headers["content-type"].startswith("application/xml")
    assert res.headers["content-disposition"] == 'inline; filename="IA.AAI.sc3ml.xml"'


@needs_sample
def test_stationxml_is_converted_from_sc3ml(client, metadata):
    metadata.file = SC3ML_SAMPLE.read_bytes()
    res = download(client, "stationxml")
    assert res.status_code == 200
    assert metadata_format(res.content) == "stationxml"
    converted = read_inventory(io.BytesIO(res.content), format="STATIONXML")
    original = read_inventory(io.BytesIO(metadata.file))
    assert converted.get_contents()["channels"] == original.get_contents()["channels"]
    assert res.headers["content-disposition"] == 'inline; filename="IA.AAI.station.xml"'


def test_a_stationxml_source_is_passed_on_and_has_no_sc3ml(client, metadata):
    res = download(client, "stationxml")  # the fake sends StationXML by default
    assert res.status_code == 200 and metadata_format(res.content) == "stationxml"
    res = download(client, "sc3ml")
    assert res.status_code == 502 and "does not provide SC3ML" in res.json()["detail"]


def test_the_file_comes_from_the_station_network_without_redirects(client, metadata):
    download(client, "stationxml", "KAPI")
    assert metadata.requests == [("http://inventory.test/inventory/II.KAPI.xml", 30, False)]
    res = download(client, "stationxml", "KAPI")
    assert res.headers["content-disposition"] == 'inline; filename="II.KAPI.station.xml"'


def test_failures(client, metadata):
    assert download(client, "stationxml", "NOPE").status_code == 404
    assert download(client, "pdf").status_code == 422
    metadata.unknown = True
    assert download(client, "sc3ml").status_code == 400
    metadata.unknown, metadata.html = False, True
    res = download(client, "stationxml")
    assert res.status_code == 502 and "readable metadata file" in res.json()["detail"]
    metadata.html, metadata.down = False, True
    assert download(client, "sc3ml").status_code == 502


def test_metadata_format():
    assert metadata_format(b"<?xml version='1.0'?>\n<!-- x -->\n<seiscomp xmlns='a'>") == "sc3ml"
    assert metadata_format(b'<?xml version="1.0"?><FDSNStationXML schemaVersion="1.1">') == "stationxml"
    assert metadata_format(b"<!doctype html><html>") is None
    assert metadata_format(b"") is None
