# Station Quality History App

This internal FastAPI service updates BMKG seismic station instrument history. It reads StationXML metadata, records channels and FDSN location codes, stores sensor and digitizer names, and generates instrument response plots. The Express server calls this service when an operator refreshes history and when the dashboard needs a response image.

## Local setup

Run from `history_app/` so the app can find `.env` and `static/`. Use the Conda environment `py313`. Create it first with `conda create -n py313 python=3.13 pip` if needed.

```powershell
conda activate py313
python -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

| Setting | Purpose |
| --- | --- |
| `SQLALCHEMY_DATABASE_URL` | Connection to the same MySQL database as Express. Use a SQLAlchemy URL such as `mysql+pymysql://USER:PASSWORD@HOST:3306/DATABASE`. |
| `INV_URL` | StationXML URL template containing `{station_code}`. The service uses the station's own FDSN network when resolving the URL. |
| `LOG_FILE_PATH` | Path to the service log. |
| `INV_TIMEOUT`, `INV_RETRIES`, `INV_RETRY_DELAY` | Optional StationXML request timeout and retry settings. |

Apply shared schema migrations from [server/](../server/readme.md). Before using a history update on an existing database, confirm that `INV_URL` matches the stored source in `metadata_XML_path`. When the source changes, the next history update deletes the stored instrument history and response plots before rebuilding the requested station.

```powershell
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Check [http://127.0.0.1:8000/healthy](http://127.0.0.1:8000/healthy) for the process health response. The internal API documentation is at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs). Keep this service on a private interface in production. Its write endpoints are intended for trusted callers.

## Maintenance scripts

Run these scripts from `history_app/`. They call running services over HTTP and can write station data.

| Script | Configuration and purpose |
| --- | --- |
| `station_history_filler.py --config PATH` | Refreshes instrument history for a slice of stations. Set `RANGE=start:end` in the config file and configure the station list and update URLs. See [.filler1.env.example](.filler1.env.example). |
| `station_update_accelero.py --config PATH` | Uses the same range format to update accelerometer installation status. Configure the station list and accelerometer update URLs. |
| `station_location_correction.py` | Updates coordinates using the station list and location update URLs from `.env`. |
| `station_quality_filler.py --config PATH` | Calls the QC fill endpoint configured as `STASIUN_QUALITY_FILLER_URL`. |
| `update_slmon_digitizer.py --config PATH` | Reads a local SLMON station file using `FILE_PATH` and sends digitizer and sensor values to `API_URL`. |

## Tests and source layout

```powershell
conda activate py313
python -m pytest -p no:cacheprovider tests
```

Tests use temporary SQLite and simulated upstream services. They exercise history endpoints, StationXML handling, plot generation, and maintenance scripts.

| Path | Responsibility |
| --- | --- |
| [main.py](main.py) and [config.py](config.py) | FastAPI startup, health route, and settings |
| [routers](routers) | Station and instrument history endpoints |
| [core/save_to_db.py](core/save_to_db.py) | StationXML processing and response plots |
| [models/models.py](models/models.py) | SQLAlchemy mappings for shared tables |
| [static/public/response](static/public/response) | Generated instrument response plots |
| [tests](tests) | Endpoint and script tests |
