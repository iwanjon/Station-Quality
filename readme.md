# Station Quality Control

Station Quality Control monitors BMKG seismic stations in Indonesia. It brings station metadata, maps, availability, data quality, latency, instrument history, and station documents together in one dashboard.

| App | What it does | Local address | Documentation |
| --- | --- | --- | --- |
| Client | React dashboard for station monitoring and permitted edits | http://localhost:5173 | [Client README](client/README.md) |
| Server | Express API, authentication, uploads, and shared MySQL migrations | http://localhost:5000 | [Server README](server/readme.md) |
| History app | FastAPI service for StationXML, instrument history, and response plots | http://127.0.0.1:8000 | [History app README](history_app/README.md) |
| Private dashboard | Django admin for internal database administration | http://127.0.0.1:8001 | [Private admin README](privat_dashboard/README.md) |

## Run locally

1. Start MySQL and configure the Express server to use your Station Quality database. Apply shared schema migrations from `server/`, then start the API. Redis is optional and provides caching.
2. Start the client in another terminal. In development its API requests go through the Vite proxy to the Express server.
3. Start `history_app` in the Conda `py313` environment for history refreshes and instrument response images. Use the same Station Quality database as Express.
4. Start the Django admin separately in `django314` when you need it. Use port 8001 if the history app is already using 8000. The Django admin also connects directly to MySQL.

Each component README lists its commands and configuration. The project runs directly with Node.js and Conda. The existing Docker files are retained for reference.

## Database ownership

Express owns shared schema changes through Sequelize migrations in [server/migrations](server/migrations). FastAPI and Django map the shared tables. Django also has separate migrations for its own login, session, and admin tables.

Start with the [database guide](server/DATABASE.md) when setting up or upgrading a database, and use the [server testing guide](server/TESTING.md) to configure a separate test database.

## Import station and availability data

- For station records, download the CSV template from the **Station Map** page. Fill it in, save it as CSV if you edited it in Excel, and upload it from the same page with an account that has import permission. The repo includes [a sample CSV](test_station.csv).
- For historical availability JSON, [convert_station_codes.py](convert_station_codes.py) maps station codes to database IDs. [import_availability_data.py](import_availability_data.py) then reads the converted JSON and writes availability records. Run the importer with `--dry-run` first and confirm the target database before importing.

```powershell
conda activate py313
python convert_station_codes.py data_availability_raw.json data_availability_converted.json
python import_availability_data.py data_availability_converted.json --dry-run
```
