import { TileLayer } from "react-leaflet";

const DEFAULT_ATTRIBUTION = '&copy; <a href="https://osm.org/copyright">OSM</a>';

/** OpenStreetMap base layer. Pages differ only in the attribution text. */
export const OsmTileLayer = ({ attribution = DEFAULT_ATTRIBUTION }: { attribution?: string }) => (
  <TileLayer attribution={attribution} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
);
