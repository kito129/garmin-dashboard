"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { getVersion, setWorkerUrl } from "maplibre-gl";
import { useTheme } from "next-themes";
import { useMemo } from "react";
import Map, { Layer, Marker, NavigationControl, Source } from "react-map-gl/maplibre";

// Served from /public by scripts/copy-maplibre-worker.mjs; the version busts stale caches.
setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${getVersion()}`);

// OpenFreeMap: free vector tiles, no API key.
const STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

export type Track = { color: string; lat: (number | null)[]; lon: (number | null)[] };

function toCoordinates(track: Track): [number, number][] {
  const coords: [number, number][] = [];
  for (let i = 0; i < track.lat.length; i++) {
    const lat = track.lat[i];
    const lon = track.lon[i];
    if (lat !== null && lon !== null) coords.push([lon, lat]);
  }
  return coords;
}

function Dot({ color, size = 12, ring = "white" }: { color: string; size?: number; ring?: string }) {
  return (
    <div
      style={{ width: size, height: size, background: color, border: `2px solid ${ring}`, borderRadius: "50%" }}
      className="shadow"
    />
  );
}

export default function RouteMap({
  tracks,
  hover,
  height = 360,
}: {
  tracks: Track[];
  // Position of the chart cursor on the first track, if any.
  hover?: { lat: number; lon: number } | null;
  height?: number;
}) {
  const { resolvedTheme } = useTheme();
  const lines = useMemo(() => tracks.map(toCoordinates), [tracks]);

  const bounds = useMemo(() => {
    const all = lines.flat();
    if (!all.length) return null;
    const lons = all.map((c) => c[0]);
    const lats = all.map((c) => c[1]);
    return [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ] as [[number, number], [number, number]];
  }, [lines]);

  if (!bounds) return null;

  return (
    <div className="overflow-hidden rounded-md border" style={{ height }}>
      <Map
        initialViewState={{ bounds, fitBoundsOptions: { padding: 40 } }}
        mapStyle={STYLES[resolvedTheme === "dark" ? "dark" : "light"]}
        attributionControl={{ compact: true }}
        style={{ width: "100%", height: "100%" }}
      >
        <NavigationControl position="top-right" showCompass={false} />
        {lines.map((coordinates, i) => (
          <Source key={i} id={`track-${i}`} type="geojson" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } }}>
            <Layer
              id={`track-${i}-line`}
              type="line"
              layout={{ "line-join": "round", "line-cap": "round" }}
              paint={{ "line-color": tracks[i].color, "line-width": 3, "line-opacity": 0.9 }}
            />
          </Source>
        ))}
        {lines.map((coordinates, i) =>
          coordinates.length ? (
            <Marker key={`start-${i}`} longitude={coordinates[0][0]} latitude={coordinates[0][1]}>
              <Dot color={tracks[i].color} />
            </Marker>
          ) : null,
        )}
        {lines[0]?.length > 1 && (
          <Marker longitude={lines[0].at(-1)![0]} latitude={lines[0].at(-1)![1]}>
            <Dot color="white" ring={tracks[0].color} />
          </Marker>
        )}
        {hover && (
          <Marker longitude={hover.lon} latitude={hover.lat}>
            <Dot color={tracks[0].color} size={16} />
          </Marker>
        )}
      </Map>
    </div>
  );
}
