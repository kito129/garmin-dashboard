"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  getVersion,
  type RasterDEMSourceSpecification,
  setWorkerUrl,
  type SkySpecification,
  type TerrainSpecification,
} from "maplibre-gl";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";
import Map, {
  Layer,
  type MapLayerMouseEvent,
  type MapRef,
  Marker,
  NavigationControl,
  Source,
} from "react-map-gl/maplibre";
import { routePoints } from "@/lib/metrics/route-gradient";

// Served from /public by scripts/copy-maplibre-worker.mjs; the version busts stale caches.
setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${getVersion()}`);

// OpenFreeMap: free vector tiles, no API key.
const STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

// Mapterhorn: free elevation tiles, no API key (https://tiles.mapterhorn.com/tilejson.json). The
// global layer goes to z12; finer zooms exist only in some regions, so MapLibre overzooms z12.
const DEM: Omit<RasterDEMSourceSpecification, "type"> = {
  tiles: ["https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"],
  encoding: "terrarium",
  tileSize: 512,
  maxzoom: 12,
  attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer">© Mapterhorn</a>',
};
const TERRAIN: TerrainSpecification = { source: "dem", exaggeration: 1.3 };
// react-maplibre removes terrain on null; undefined leaves the last terrain in place.
const NO_TERRAIN = null as unknown as TerrainSpecification;
const PITCH_3D = 60;

// Basemap chrome, like the basemap styles themselves: not data colors.
const SKY: Record<"light" | "dark", SkySpecification> = {
  light: {
    "sky-color": "#a9cbe8",
    "horizon-color": "#e6edf2",
    "fog-color": "#f3f3f1",
    "sky-horizon-blend": 0.6,
    "horizon-fog-blend": 0.6,
    "fog-ground-blend": 0.8,
  },
  dark: {
    "sky-color": "#0f1b26",
    "horizon-color": "#22303b",
    "fog-color": "#171717",
    "sky-horizon-blend": 0.6,
    "horizon-fog-blend": 0.6,
    "fog-ground-blend": 0.8,
  },
};

export type Track = { color: string; lat: (number | null)[]; lon: (number | null)[] };
// A track colored by a metric: the `line-gradient` over line-progress, and the casing under it.
export type Heat = { gradient: unknown[]; casing: string };
// A stretch to set apart (the zoom window of the data charts), drawn as a halo of this color.
export type Highlight = { coords: [number, number][]; color: string };

const line = (coordinates: [number, number][]) =>
  ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } }) as const;
const NOTHING: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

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
  heat,
  terrain = false,
  highlight,
  onTrackHover,
  className = "h-[360px]",
}: {
  tracks: Track[];
  // Position of the chart cursor on the first track, if any.
  hover?: { lat: number; lon: number } | null;
  // The rest applies to the first track only (the activity page; compare passes none of it).
  heat?: Heat | null;
  // Drape the route on 3D terrain with hillshade and a tilted camera.
  terrain?: boolean;
  highlight?: Highlight | null;
  // The map position under the mouse while it is on the first track, null when it leaves.
  onTrackHover?: (position: { lon: number; lat: number } | null) => void;
  // The size of the map box.
  className?: string;
}) {
  const { resolvedTheme } = useTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const mapRef = useRef<MapRef>(null);
  const lines = useMemo(() => tracks.map((track) => routePoints(track.lat, track.lon).coords), [tracks]);
  const features = useMemo(() => lines.map(line), [lines]);
  const highlightData = useMemo(
    () => (highlight && highlight.coords.length > 1 ? line(highlight.coords) : NOTHING),
    [highlight],
  );
  // Hillshade goes under the basemap labels; the id of the first label layer differs per style.
  const [firstSymbol, setFirstSymbol] = useState<string | undefined>();

  const bounds = useMemo(() => {
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const coords of lines) {
      for (const [lon, lat] of coords) {
        west = Math.min(west, lon);
        east = Math.max(east, lon);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
      }
    }
    return west <= east
      ? ([
          [west, south],
          [east, north],
        ] as [[number, number], [number, number]])
      : null;
  }, [lines]);

  // Tilt into 3D and back; the first render starts at the right pitch through initialViewState.
  const firstTerrain = useRef(terrain);
  useEffect(() => {
    if (terrain === firstTerrain.current) return;
    firstTerrain.current = terrain;
    mapRef.current?.easeTo({ pitch: terrain ? PITCH_3D : 0, bearing: terrain ? undefined : 0, duration: 800 });
  }, [terrain]);

  // In 3D the layers on the terrain are drawn into cached textures that a style switch does not
  // redraw, so the old theme stays on screen. Setting the terrain again rebuilds them.
  const lastTheme = useRef(theme);
  useEffect(() => {
    if (theme === lastTheme.current) return;
    lastTheme.current = theme;
    const map = mapRef.current?.getMap();
    map?.once("idle", () => {
      const current = map.getTerrain();
      if (!current) return;
      map.setTerrain(null);
      map.setTerrain(current);
    });
  }, [theme]);

  // Mouse moves fire faster than frames; report at most once per frame.
  const frame = useRef<number | null>(null);
  const pending = useRef<{ lon: number; lat: number } | null>(null);
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );
  const report = (position: { lon: number; lat: number } | null) => {
    pending.current = position;
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      onTrackHover?.(pending.current);
    });
  };
  const onMouseMove = (event: MapLayerMouseEvent) =>
    report(event.features?.length ? { lon: event.lngLat.lng, lat: event.lngLat.lat } : null);

  if (!bounds) return null;
  const end = lines[0]?.length > 1 ? lines[0].at(-1) : undefined;

  return (
    <div className={`overflow-hidden rounded-md border ${className}`}>
      <Map
        ref={mapRef}
        initialViewState={{ bounds, fitBoundsOptions: { padding: 40 }, pitch: terrain ? PITCH_3D : 0 }}
        mapStyle={STYLES[theme]}
        maxPitch={85}
        terrain={terrain ? TERRAIN : NO_TERRAIN}
        sky={SKY[theme]}
        attributionControl={{ compact: true }}
        style={{ width: "100%", height: "100%" }}
        interactiveLayerIds={onTrackHover ? ["track-0-hit"] : undefined}
        onMouseMove={onTrackHover ? onMouseMove : undefined}
        onMouseLeave={onTrackHover ? () => report(null) : undefined}
        onStyleData={(event) => {
          const id = event.target.getStyle()?.layers?.find((layer) => layer.type === "symbol")?.id;
          if (id !== firstSymbol) setFirstSymbol(id);
        }}
      >
        {/* The control reads showCompass only when created; remount it when the view changes. */}
        <NavigationControl key={terrain ? "3d" : "2d"} position="top-right" showCompass={terrain} visualizePitch />
        {/* Always declared: an unused raster-dem source loads no tiles. */}
        <Source id="dem" type="raster-dem" {...DEM} />
        {terrain && firstSymbol && (
          <Source id="dem-hillshade" type="raster-dem" {...DEM}>
            <Layer
              id="hillshade"
              type="hillshade"
              beforeId={firstSymbol}
              paint={{ "hillshade-method": "multidirectional", "hillshade-exaggeration": 0.15 }}
            />
          </Source>
        )}
        {/* Always mounted, before the tracks: layers keep their mount order, also when a theme switch
            re-adds them all, so the halo stays under the line without a beforeId. */}
        <Source id="highlight" type="geojson" data={highlightData}>
          <Layer
            id="highlight-halo"
            type="line"
            layout={{ "line-join": "round", "line-cap": "round" }}
            paint={{ "line-color": highlight?.color ?? tracks[0].color, "line-width": 12, "line-opacity": 0.35 }}
          />
        </Source>
        {features.map((data, i) => (
          // lineMetrics is what line-gradient measures line-progress with.
          <Source key={i} id={`track-${i}`} type="geojson" data={data} lineMetrics={i === 0}>
            {i === 0 && (
              // Always mounted, and hidden without heat: a layer mounted later goes on top, so adding
              // the casing only when a metric is picked would draw it over the line.
              <Layer
                id="track-0-casing"
                type="line"
                layout={{ "line-join": "round", "line-cap": "round" }}
                paint={{
                  "line-color": heat?.casing ?? tracks[0].color,
                  "line-width": 7,
                  "line-opacity": heat ? 0.55 : 0,
                }}
              />
            )}
            <Layer
              id={`track-${i}-line`}
              type="line"
              layout={{ "line-join": "round", "line-cap": "round" }}
              paint={
                i === 0 && heat
                  ? { "line-gradient": heat.gradient as never, "line-width": 4 }
                  : { "line-color": tracks[i].color, "line-width": 3, "line-opacity": 0.9 }
              }
            />
            {i === 0 && onTrackHover && (
              // A wide invisible line, so the route is easy to hover.
              <Layer
                id="track-0-hit"
                type="line"
                paint={{ "line-color": tracks[0].color, "line-width": 18, "line-opacity": 0 }}
              />
            )}
          </Source>
        ))}
        {lines.map((coordinates, i) =>
          coordinates.length ? (
            <Marker key={`start-${i}`} longitude={coordinates[0][0]} latitude={coordinates[0][1]}>
              <Dot color={tracks[i].color} />
            </Marker>
          ) : null,
        )}
        {end && (
          <Marker longitude={end[0]} latitude={end[1]}>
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
