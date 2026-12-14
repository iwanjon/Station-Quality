# Station Quality Client

This React, TypeScript, and Vite app is the browser dashboard for BMKG seismic stations. The home page summarizes station health. Signed-in users can explore station maps, daily data quality, availability, performance plots, instrument history, and station records. Edit controls depend on the permissions granted by the Express API.

## Local development

Use Node.js 22.12 or later and start the [Express server](../server/readme.md) on port 5000. From `client/`:

```powershell
npm ci
npm run dev
```

Open [http://localhost:5173/](http://localhost:5173/). Vite proxies `/api` to `http://localhost:5000`. If you change the API port locally, update the proxy target in [vite.config.ts](vite.config.ts).

Copy [.env.example](.env.example) to `.env` if you need to configure the API origin or optional sidebar links.

| Setting | Purpose |
| --- | --- |
| `VITE_SERVER_BASE_URL` | API origin used in a production build. Leave it empty when the web server serves the client and forwards `/api` on the same origin. |
| `VITE_INVENTARIS_ALAT_URL` | Link to the equipment inventory. |
| `VITE_WAVEFORM_VIEWER_URL` | Link to the external waveform viewer. |

Vite bundles `VITE_*` values into the browser app. Put secrets in the server configuration. Vite selects development or production from the command, so omit `NODE_ENV=production` from the client `.env`.

## Check and build

```powershell
npm run lint -- --max-warnings=0
npm run build
npm run preview
```

The build runs TypeScript checks and writes static files to `dist/`. Preview serves that build locally. It uses the API base URL embedded at build time, so configure that URL or arrange a same-origin API route when checking login and live data. To deploy, serve `dist/` with an SPA fallback to `index.html` so routes such as `/station-map` also work when opened directly.

## Where to make changes

| Path | Responsibility |
| --- | --- |
| [src/routes/index.tsx](src/routes/index.tsx) | Page routes and protected pages |
| [src/pages](src/pages) and [src/components](src/components) | Page screens and shared components |
| [src/utilities/AxiosServer.tsx](src/utilities/AxiosServer.tsx) | API requests, cookies, and expired-session handling |
| [public/plot](public/plot) | Static station performance plots |
