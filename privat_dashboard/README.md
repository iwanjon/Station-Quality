# Station Quality Private Admin

Station Quality Private Admin is an internal Django admin for maintaining BMKG seismic station data. It connects directly to the same MySQL database as the Station Quality API and history service. Operators can search records, filter lists, and edit station information using the built-in Django admin forms. To run this admin locally, you need MySQL and Django.

## What you can manage

| Admin section | What it contains |
| --- | --- |
| Stations | Station codes, coordinates, operational status, network groups, responsible UPTs, equipment, and shelter details. SLMON sensor names are displayed as read-only fields. |
| Station instrument history | Instrument records by station, FDSN channel, location code, and installation period. |
| Daily availability and latency history | Daily availability percentages and SLMON latency snapshots. |
| Reference data | Provinces, network groups, and technical operating units (UPTs). |
| Dashboard access | Station Quality users, roles, API permissions, role assignments, and sessions. Django's own **Users** under **Authentication and Authorization** are the accounts used to sign in to this admin. |
| Documents and database migrations | View-only records. Express manages station files, and Sequelize manages the migration ledger. |

Start with **Stations**, then search by station code or use the status, province, and UPT filters. In **Station instrument history**, search by station code, channel, or location code. Keep existing database values such as `aktif` and `nonaktif` when entering a station's operational status. Changes saved to shared records are visible to the other Station Quality services.

## Set up locally

Use Python 3.14 in the `django314` Conda environment. From the repository root, run these PowerShell commands. Create the environment first with `conda create -n django314 python=3.14 pip` if needed.

```powershell
cd privat_dashboard/adminpanel
conda activate django314
python -m pip install Django==6.0.3 django-environ==0.13.0 mysqlclient==2.2.8 bcrypt==5.0.0
if (-not (Test-Path .env)) { Copy-Item .exampleenv .env }
```

Set the following values in `privat_dashboard/adminpanel/.env`.

| Setting | Value |
| --- | --- |
| `SECRET_KEY` | A private random key for this Django installation. Generate one with `python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"`. |
| `DATABASE_URL` | MySQL connection URL for the migrated Station Quality database, in the form `mysql://USER:PASSWORD@HOST:3306/DATABASE`. URL-encode reserved characters in the username or password. |
| `ALLOWED_HOSTS` | Comma-separated hostnames or IP addresses, with no scheme or port. For local use, set `localhost,127.0.0.1`. |
| `DEBUG` | Use `False` in production for generic error pages. Use `True` locally when you need Django's debug pages. |
| `DJANGO_SCRIPT_NAME` | Optional mount prefix. Use `/` for an admin at `/admin/` or `/private/admin` for an admin at `/private/admin/admin/`. |

Restart Django after changing `.env` so it reads the updated settings.

### Database setup and sign-in

Run shared schema migrations from `server/` with `npm run migrate`. Django maps the Station Quality tables as unmanaged models. Django's separate migrations create and maintain its own login, session, and admin tables.

From `privat_dashboard/adminpanel`, run `python manage.py showmigrations` to see which Django migrations are applied. On a fresh database, run `python manage.py migrate` after the server migrations, then create the first Django admin account.

```powershell
python manage.py createsuperuser
```

If you already have a Django admin account and forgot its password, run `python manage.py changepassword YOUR_USERNAME`.

### Start the admin

```powershell
python manage.py check
python manage.py runserver 127.0.0.1:8000 --insecure
```

- For `DJANGO_SCRIPT_NAME=/` or an unset local prefix, open [http://127.0.0.1:8000/admin/](http://127.0.0.1:8000/admin/).
- For `DJANGO_SCRIPT_NAME=/private/admin`, open [http://127.0.0.1:8000/private/admin/](http://127.0.0.1:8000/private/admin/). The mount URL redirects to the admin index under it.

The bare local address returns 404. The `--insecure` flag serves the admin CSS and JavaScript during local testing with `DEBUG=False`.

## Deploy with Apache

Use Apache with mod_wsgi and the WSGI entry point at [adminpanel/adminpanel/wsgi.py](adminpanel/adminpanel/wsgi.py). Set `DEBUG=False`, configure `ALLOWED_HOSTS` for the public-facing admin hostname or IP, and serve the admin over HTTPS. Set `DJANGO_SCRIPT_NAME` to the same mount path as Apache. The WSGI default is `/private/admin`.

From `privat_dashboard/adminpanel`, run the deployment check and collect the admin assets.

```powershell
python manage.py check --deploy
python manage.py collectstatic
```

Configure Apache to serve `adminpanel/static_root` at the mount's static URL, such as `/private/admin/static/`. With Django mounted at `/private/admin`, Apache handles requests to the bare host separately. Reload the WSGI application after changing its environment or Python code.

## Run the tests

From `privat_dashboard/adminpanel` in `django314`:

```powershell
python manage.py test --settings=adminpanel.test_settings
```

The tests use temporary in-memory SQLite. They cover access to the admin, shared record lists, station and history edits, read-only records, password changes, and routing.

## Where to make changes

| File | Responsibility |
| --- | --- |
| [adminpanel/adminpanel/settings.py](adminpanel/adminpanel/settings.py) | Database, host, URL prefix, and static file settings |
| [adminpanel/adminpanel/urls.py](adminpanel/adminpanel/urls.py) | Admin routes and mount-path redirect |
| [adminpanel/db_manager/models.py](adminpanel/db_manager/models.py) | Django mappings and labels for shared tables |
| [adminpanel/db_manager/admin.py](adminpanel/db_manager/admin.py) | Admin lists, search, filters, and edit screens |
| [adminpanel/db_manager/form.py](adminpanel/db_manager/form.py) | Dashboard account validation and password handling |
| [adminpanel/db_manager/tests.py](adminpanel/db_manager/tests.py) | Admin integration tests |
