"""The cron scripts, run as real processes against a small local fake of the services."""
import http.server
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import pytest

from conftest import APP_DIR

STATIONS = [{"kode_stasiun": code, "net": "IA", "status": "aktif"} for code in ("AAA", "BBB", "CCC", "DDD")] + [
    {"kode_stasiun": "OLD", "net": "IA", "status": "dismantled"},
    {"kode_stasiun": "OFF", "net": "IA", "status": "nonaktif"},
]


class Fake(http.server.BaseHTTPRequestHandler):
    """GET /stations lists STATIONS (or fails); PUT /update/<code> answers 500 for BBB, waits 5 s for SLOW."""
    puts = []
    stations_status = 200
    slmon_answer = {"failed_count": 0, "failures": []}
    slow = False

    def _send(self, status, body=b""):
        self.send_response(status)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/stations":
            body = STATIONS if Fake.stations_status == 200 else {"success": False, "message": "Unauthorized"}
            self._send(Fake.stations_status, json.dumps(body).encode())
        else:
            self._send(200, b"[]")

    def do_PUT(self):
        length = int(self.headers.get("content-length") or 0)
        Fake.puts.append((self.path, self.rfile.read(length)))
        if self.path.endswith("/AAA") and Fake.slow:
            time.sleep(5)
        if self.path == "/slmon":
            self._send(200, json.dumps(Fake.slmon_answer).encode())
        else:
            self._send(500 if self.path.endswith("/BBB") else 204, b'{"detail": "broken"}' if self.path.endswith("/BBB") else b"")

    def log_message(self, *args):
        pass


@pytest.fixture
def fake():
    Fake.puts, Fake.stations_status, Fake.slow = [], 200, False
    Fake.slmon_answer = {"failed_count": 0, "failures": []}
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fake)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


def run(script, base, *args, **env):
    """Runs a script from a temporary folder, so its log files land there. Environment wins over .env."""
    work = Path(tempfile.mkdtemp(prefix="cron_"))
    config = work / "range.env"
    config.write_text("RANGE=0:3\n")
    values = {
        "GET_STATIONS_PATH": f"{base}/stations",
        "UPDATE_HISTORY_STATION_PATH": f"{base}/update/{{}}",
        "UPDATE_ACCELERO_STATION_PATH": f"{base}/update/{{}}",
        "UPDATE_LOCATION_STATION_PATH": f"{base}/update/{{}}",
        "RANGE": "0:3",
        "CRON_REQUEST_TIMEOUT": "",
        "CRON_STATION_STATUSES": "",
        **env,
    }
    process = subprocess.run(
        [sys.executable, str(APP_DIR / script), *[a.replace("CONFIG", str(config)) for a in args]],
        cwd=work, env={**os.environ, **values, "PYTHONPATH": str(APP_DIR), "PYTHONIOENCODING": "utf-8"},
        capture_output=True, text=True, timeout=120,
    )
    logs = "".join(p.read_text(encoding="utf-8", errors="replace") for p in work.glob("*.log"))
    return process.returncode, logs + process.stdout + process.stderr


@pytest.mark.parametrize("script, args", [
    ("station_history_filler.py", ["--config", "CONFIG"]),
    ("station_update_accelero.py", ["--config", "CONFIG"]),
])
def test_range_scripts_check_every_answer(fake, script, args):
    code, output = run(script, fake, *args)
    assert [p for p, _ in Fake.puts] == ["/update/AAA", "/update/BBB", "/update/CCC"]
    assert code == 1
    assert "BBB: status 500" in output and "broken" in output
    assert "2 succeeded, 1 failed: BBB" in output
    assert '"message": "None"' not in output  # the old logging wrote "None" instead of the error


def test_location_script_checks_every_station(fake):

    code, output = run("station_location_correction.py", fake)
    assert code == 1  # BBB fails here too
    assert len(Fake.puts) == 4  # the dismantled and inactive stations are skipped
    assert "4 of 6 stations have status aktif" in output


def test_the_statuses_to_process_can_be_chosen(fake):
    run("station_location_correction.py", fake, CRON_STATION_STATUSES="aktif, NONAKTIF")
    assert [p for p, _ in Fake.puts][-1] == "/update/OFF" and len(Fake.puts) == 5
    Fake.puts = []
    run("station_location_correction.py", fake, CRON_STATION_STATUSES="all")
    assert len(Fake.puts) == 6
    Fake.puts = []
    code, output = run("station_location_correction.py", fake, CRON_STATION_STATUSES="unknown")
    assert code == 1 and Fake.puts == [] and "no station has status unknown" in output


def test_a_slow_answer_is_given_up_after_the_timeout(fake):
    Fake.slow = True
    started = time.monotonic()
    code, output = run("station_history_filler.py", fake, "--config", "CONFIG", CRON_REQUEST_TIMEOUT="1")
    assert time.monotonic() - started < 15
    assert code == 1
    assert "AAA: no answer within 1.0 s" in output
    assert [p for p, _ in Fake.puts] == ["/update/AAA", "/update/BBB", "/update/CCC"]  # the run goes on


def test_an_unreadable_station_list_is_reported(fake):
    Fake.stations_status = 401
    code, output = run("station_history_filler.py", fake, "--config", "CONFIG")
    assert code == 1
    assert "could not read the station list" in output and "401" in output
    assert Fake.puts == []


def test_quality_script_needs_its_address(fake):
    code, output = run("station_quality_filler.py", fake, "--config", "CONFIG", STASIUN_QUALITY_FILLER_URL="")
    assert code == 1
    assert "STASIUN_QUALITY_FILLER_URL is not set" in output
    code, _ = run("station_quality_filler.py", fake, "--config", "CONFIG", STASIUN_QUALITY_FILLER_URL=f"{fake}/qc")
    assert code == 0


SLMON_LINE = "10.1.2.3 IA AAA 00 SH Z -6.1234 106.5678 stage1 Centaur-2019 STS-2.5 Titan\n"


def test_slmon_script_sends_sensors_and_reports_unknown_stations(fake):
    work = Path(tempfile.mkdtemp(prefix="slmon_"))
    (work / "slmon.txt").write_text(SLMON_LINE)
    (work / "slmon.env").write_text(f"FILE_PATH={work / 'slmon.txt'}\nAPI_URL={fake}/slmon\n")
    code, _ = run("update_slmon_digitizer.py", fake, f"--config={work / 'slmon.env'}")
    assert code == 0
    sent = json.loads(Fake.puts[0][1])[0]
    assert (sent["datalogger"], sent["sensor_bb"], sent["sensor_acc"]) == ("Centaur-2019", "STS-2.5", "Titan")

    Fake.slmon_answer = {"failed_count": 1, "failures": [{"station_code": "AAA", "status": "not found"}]}
    code, output = run("update_slmon_digitizer.py", fake, f"--config={work / 'slmon.env'}")
    assert code == 1
    assert "1 of 1 stations were not updated" in output
