# @bmkg/station-sidebar

The sidebar shared by the BMKG monitoring apps: **one menu, one look, one
component**. Station Quality (`client/`) and the waveform viewer
(`interactive-seismogram-viewer-frontend`) both install it, so a change here
shows up in both.

| To change | Edit |
|---|---|
| Menu items (add, rename, reorder, remove) | `src/menu.js` |
| Look (colours, sizes) | `src/station-sidebar.css` |
| Icons | `src/icons.jsx` |
| Behaviour | `src/StationSidebar.jsx` |

Plain React + plain CSS (no build step, no Tailwind). Each app's Vite compiles it.

## Install

Neither app installs it from npm: each app's `.env` names this folder, and its
`vite.config` points `@bmkg/station-sidebar` there, for `npm run dev` and
`npm run build` alike. Edits show up at once in running dev servers; production
needs a rebuild of each app.

```
# Station Quality, client/.env (relative to client/)
STATION_SIDEBAR_PATH=../packages/station-sidebar
# waveform viewer, .env (relative to the viewer folder)
STATION_SIDEBAR_PATH=../../stasiun quality/Station-Quality/packages/station-sidebar
```

The path may also be absolute. When it is missing or wrong, `npm run dev` and
`npm run build` stop with a message saying so. Station Quality's type check
(`tsc`) cannot read `.env`, so `client/tsconfig.app.json` holds a fixed path to
`src/index.d.ts` for types only.

Both apps' `vite.config` set `resolve.dedupe: ['react', 'react-dom']`, so the
package uses the app's React (two copies of React break hooks).

## Use

```jsx
import { StationSidebar } from "@bmkg/station-sidebar";

<StationSidebar
  app="station-quality"                       // the app showing it
  appUrls={{ "waveform-viewer": "http://...", "inventaris-alat": "http://..." }}
  open={open}
  onOpenChange={setOpen}
  isActive={(item) => item.path === pathname}
  onNavigate={(item, event) => {              // optional: open own pages yourself
    if (item.app === "station-quality") { event.preventDefault(); navigate(item.path); }
  }}
  footerItems={[{ label: "Logout", icon: "logout", onClick: logout, tone: "danger" }]}
  style={{ "--ss-top": "3rem" }}              // optional: --ss-top, --ss-z
/>
```

Every item of `menu.js` is shown in every app. An item without `app` is a
Station Quality page. An item of another app links to `appUrls[app] + path`;
when that address is missing it is shown greyed out, with a hint on hover and a
warning in the browser console. TypeScript types are in `src/index.d.ts`.
