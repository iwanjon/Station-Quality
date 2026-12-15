// THE menu of every app. Edit here to add, rename, reorder or remove an item;
// Station Quality and the waveform viewer both show every item of this list.
//
// label     text shown
// icon      one of the names in icons.jsx
// path      the page inside its app, for example "/station-map"
// app       which app the page belongs to. Leave it out for a Station Quality
//           page. Others: "waveform-viewer", "inventaris-alat". Each app gets the
//           other apps' addresses from its .env; when one is missing, the item is
//           shown greyed out with a hint.
// mode      a waveform viewer tab ("fdsn" or "local")
// newTab    open in a new browser tab
// children  a submenu
//
// A new Station Quality page:  { label: "My page", icon: "map", path: "/my-page" }
// (and add its route in client/src/routes/index.tsx)

export const menu = [
  { label: "Dashboard", icon: "dashboard", app: "station-quality", path: "/" },
  { label: "Station quality", icon: "quality", app: "station-quality", path: "/station-quality" },
  { label: "Station availability", icon: "availability", app: "station-quality", path: "/station-availability" },
  { label: "Station map", icon: "map", app: "station-quality", path: "/station-map" },
  { label: "Station performance", icon: "performance", app: "station-quality", path: "/station-performance" },
  {
    label: "Waveform Viewer",
    icon: "chart",
    children: [
      // Station Quality shows the viewer inside its page at /waveform-viewer;
      // the viewer itself switches its own tab (see "mode").
      { label: "FDSN", app: "station-quality", path: "/waveform-viewer?mode=fdsn", mode: "fdsn" },
      { label: "Local File", app: "station-quality", path: "/waveform-viewer?mode=local", mode: "local" },
    ],
  },
  { label: "Inventaris Alat", icon: "inventory", app: "inventaris-alat", path: "/", newTab: true },
];
