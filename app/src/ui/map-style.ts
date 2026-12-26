import type { ExpressionSpecification, StyleSpecification } from "@maplibre/maplibre-gl-style-spec";

// The look of every map, in the app's own colours. The tiles come from OpenFreeMap and follow the
// OpenMapTiles schema, which names the layers: https://openmaptiles.org/schema/.

const dark = {
  land: "#171B27",
  town: "#1B2030",
  green: "#1D2A30",
  water: "#22335C",
  building: "#1F2536",
  street: "#262D40",
  road: "#39435E",
  edge: "#171B27",
  rail: "#2A3145",
  townName: "#C3CADD",
  roadName: "#8791AB",
  waterName: "#8BA3E0",
};

const light: typeof dark = {
  land: "#F5F6FB",
  town: "#EEF0F7",
  green: "#DFEEE4",
  water: "#C5D4F5",
  building: "#E6E9F3",
  street: "#FFFFFF",
  road: "#FFFFFF",
  edge: "#D5DAEA",
  rail: "#DDE1EE",
  townName: "#38415A",
  roadName: "#6D7690",
  waterName: "#4B62A8",
};

const source = "openmaptiles";
const regular = ["Noto Sans Regular"];

const isOneOf = (...classes: string[]): ExpressionSpecification => [
  "match",
  ["get", "class"],
  classes,
  true,
  false,
];

function style(colour: typeof dark): StyleSpecification {
  const halo = { "text-halo-color": colour.land, "text-halo-width": 1.4 };
  const roads = { source, "source-layer": "transportation", type: "line" } as const;
  const round = { "line-cap": "round", "line-join": "round" } as const;
  const big = isOneOf("motorway", "trunk", "primary");
  const medium = isOneOf("secondary", "tertiary");
  const small = isOneOf("minor", "service");
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { [source]: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": colour.land } },
      {
        id: "towns",
        type: "fill",
        source,
        "source-layer": "landuse",
        filter: ["==", ["get", "class"], "residential"],
        paint: { "fill-color": colour.town },
      },
      {
        id: "woods",
        type: "fill",
        source,
        "source-layer": "landcover",
        filter: isOneOf("wood", "grass"),
        paint: { "fill-color": colour.green, "fill-opacity": 0.8 },
      },
      {
        id: "parks",
        type: "fill",
        source,
        "source-layer": "park",
        paint: { "fill-color": colour.green, "fill-opacity": 0.8 },
      },
      {
        id: "rivers",
        type: "line",
        source,
        "source-layer": "waterway",
        paint: {
          "line-color": colour.water,
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 16, 4],
        },
      },
      {
        id: "water",
        type: "fill",
        source,
        "source-layer": "water",
        filter: ["!=", ["get", "brunnel"], "tunnel"],
        paint: { "fill-color": colour.water },
      },
      {
        id: "buildings",
        type: "fill",
        source,
        "source-layer": "building",
        minzoom: 14,
        paint: {
          "fill-color": colour.building,
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 1],
        },
      },
      {
        id: "railways",
        ...roads,
        minzoom: 11,
        filter: isOneOf("rail", "transit"),
        paint: { "line-color": colour.rail, "line-width": 1.5 },
      },
      {
        id: "street-edges",
        ...roads,
        minzoom: 14,
        filter: small,
        layout: round,
        paint: {
          "line-color": colour.edge,
          "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 14, 3, 18, 17],
        },
      },
      {
        id: "road-edges",
        ...roads,
        minzoom: 10,
        filter: ["any", big, medium],
        layout: round,
        paint: {
          "line-color": colour.edge,
          "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 10, 2.4, 14, 7, 18, 26],
        },
      },
      {
        id: "streets",
        ...roads,
        minzoom: 12.5,
        filter: small,
        layout: round,
        paint: {
          "line-color": colour.street,
          "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 12.5, 0.6, 14, 2, 18, 15],
        },
      },
      {
        id: "medium-roads",
        ...roads,
        minzoom: 9,
        filter: medium,
        layout: round,
        paint: {
          "line-color": colour.road,
          "line-width": ["interpolate", ["exponential", 1.4], ["zoom"], 9, 0.6, 14, 4, 18, 20],
        },
      },
      {
        id: "big-roads",
        ...roads,
        minzoom: 5,
        filter: big,
        layout: round,
        paint: {
          "line-color": colour.road,
          "line-width": [
            "interpolate",
            ["exponential", 1.4],
            ["zoom"],
            5,
            0.6,
            10,
            1.6,
            14,
            5,
            18,
            23,
          ],
        },
      },
      {
        id: "road-names",
        type: "symbol",
        source,
        "source-layer": "transportation_name",
        minzoom: 14,
        filter: ["has", "name"],
        layout: {
          "symbol-placement": "line",
          "text-field": ["get", "name"],
          "text-font": regular,
          "text-size": 11.5,
        },
        paint: { "text-color": colour.roadName, ...halo },
      },
      {
        id: "water-names",
        type: "symbol",
        source,
        "source-layer": "water_name",
        layout: { "text-field": ["get", "name"], "text-font": regular, "text-size": 12 },
        paint: { "text-color": colour.waterName, ...halo },
      },
      {
        id: "area-names",
        type: "symbol",
        source,
        "source-layer": "place",
        minzoom: 11.5,
        filter: isOneOf("suburb", "quarter", "neighbourhood"),
        layout: { "text-field": ["get", "name"], "text-font": regular, "text-size": 13 },
        paint: { "text-color": colour.roadName, ...halo },
      },
      {
        id: "village-names",
        type: "symbol",
        source,
        "source-layer": "place",
        minzoom: 10,
        filter: ["==", ["get", "class"], "village"],
        layout: { "text-field": ["get", "name"], "text-font": regular, "text-size": 12.5 },
        paint: { "text-color": colour.townName, ...halo },
      },
      {
        id: "town-names",
        type: "symbol",
        source,
        "source-layer": "place",
        minzoom: 5,
        maxzoom: 15,
        filter: isOneOf("city", "town"),
        layout: {
          "symbol-sort-key": ["get", "rank"],
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Bold"],
          "text-size": ["match", ["get", "class"], "city", 16, 14],
        },
        paint: { "text-color": colour.townName, ...halo },
      },
    ],
  };
}

const styles = { dark: style(dark), light: style(light) };

export const mapStyle = (isDark: boolean) => styles[isDark ? "dark" : "light"];

const withoutWords = ({ layers, ...rest }: StyleSpecification): StyleSpecification => ({
  ...rest,
  layers: layers.filter(
    (layer) =>
      layer.type !== "symbol" &&
      !("source-layer" in layer && layer["source-layer"] === "transportation"),
  ),
});
const plain = { dark: withoutWords(styles.dark), light: withoutWords(styles.light) };
/** Only land and water, for a map with names of its own. */
export const plainMapStyle = (isDark: boolean) => plain[isDark ? "dark" : "light"];
