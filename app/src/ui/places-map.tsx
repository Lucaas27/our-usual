import {
  type CameraRef,
  GeoJSONSource,
  Images,
  type InitialViewState,
  Layer,
  type LngLatBounds,
  Marker,
} from "@maplibre/maplibre-react-native";
import { MapPin } from "lucide-react-native";
import { type RefObject, useState } from "react";
import { StyleSheet, View } from "react-native";
import { type Kind, photosOf, type Place, type Want } from "../places";
import { useTheme } from "../theme";
import { mapStart } from "../search-area";
import type { Position } from "../squares";
import type { UkPlace } from "../uk-places";
import { BaseMap } from "./base-map";
import { KindMark } from "./kind-mark";
import { moveTime } from "./motion";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";
import { WantMark } from "./want-mark";

export type Pinned = (Place | Want) & { position: Position };

export const hasPosition = (place: Place | Want): place is Pinned => place.position !== undefined;

export const isWithin = (
  { position }: { position: Position },
  [west, south, east, north]: LngLatBounds,
) =>
  position.longitude >= west &&
  position.longitude <= east &&
  position.latitude >= south &&
  position.latitude <= north;

type Padding = { top: number; right: number; bottom: number; left: number };

function viewOf(places: Pinned[], padding: Padding) {
  const [first] = places;
  if (!first) return undefined;
  const longitudes = places.map(({ position }) => position.longitude);
  const latitudes = places.map(({ position }) => position.latitude);
  const bounds: LngLatBounds = [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
  // One place, or several in the same building, would zoom in as far as the map goes.
  const small = Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]) < 0.004;
  return small ? { center: centreOf(first.position), zoom: 15 } : { bounds, padding };
}

const centreOf = ({ longitude, latitude }: Position): [number, number] => [longitude, latitude];

/** Moves the map so that every pin can be seen. */
export function showAll(camera: CameraRef | null, places: Pinned[], padding: Padding) {
  const view = viewOf(places, padding);
  if (!view) return;
  if (view.bounds) camera?.fitBounds(view.bounds, { padding: view.padding, duration: moveTime() });
  else camera?.easeTo({ center: view.center, zoom: view.zoom, duration: moveTime() });
}

const icons = {
  Coffee: require("../../assets/map/coffee.png") as number,
  Restaurant: require("../../assets/map/restaurant.png") as number,
  "Pub or bar": require("../../assets/map/pub.png") as number,
  Bakery: require("../../assets/map/bakery.png") as number,
  Takeaway: require("../../assets/map/takeaway.png") as number,
} satisfies Record<Kind, number>;

const pointsAt = <T,>(places: T[], of: (place: T, order: number) => PointOf) => ({
  type: "FeatureCollection" as const,
  features: places.map((place, order) => {
    const { position, ...properties } = of(place, order);
    return {
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: centreOf(position) },
      properties,
    };
  }),
});
type PointOf = { position: Position; [name: string]: unknown };

/**
 * How many places get a pin of their own, which a screen reader can read. Each is a view that moves
 * with the map, and a thousand of them stop the whole screen for seconds.
 */
const mostPins = 60;

/** Scores for places you've been, a bookmark for those you want to try, and everywhere else. */
export function PlacesMap({
  places,
  inView,
  others,
  chosen,
  onChoose,
  onSettle,
  onFailed,
  startAtYou,
  first = [],
  padding,
  found,
  camera,
}: {
  places: Pinned[];
  /** Those of them that the map shows now, the best first. */
  inView: Pinned[];
  /** Places that aren't on your lists. */
  others: UkPlace[];
  /** The place under the map. Its pin is bigger, in colour, and on top. */
  chosen?: Pinned | UkPlace;
  onChoose: (place: Pinned | UkPlace) => void;
  onSettle: (bounds: LngLatBounds) => void;
  onFailed: (failed: boolean) => void;
  startAtYou: boolean;
  /** The places to open on, instead of all of them. */
  first?: Pinned[];
  /** The postcode you searched for. */
  found?: { name: string; position: Position };
  /** Keeps pins and their names clear of the edges, the buttons and the rim. */
  padding: Padding;
  camera: RefObject<CameraRef | null>;
}) {
  const { colours } = useTheme();
  const [start] = useState<InitialViewState>(
    () =>
      viewOf(first.length > 0 ? first : places, padding) ??
        // Nowhere to show yet.
        { center: centreOf(mapStart()), zoom: 13 },
  );
  const isChosen = (place: Pinned | UkPlace) => place === chosen;
  const named = chosen && !("id" in chosen) ? [...places, chosen] : places;
  const best = new Set<unknown>([...inView.slice(0, mostPins), chosen]);
  const pins = places.length > mostPins ? places.filter((place) => best.has(place)) : places;
  const dots = places.length > mostPins ? places.filter((place) => !best.has(place)) : [];
  const words = { "text-color": colours.ink, "text-halo-color": colours.background };
  return (
    <BaseMap
      start={start}
      startAtYou={startAtYou}
      camera={camera}
      onSettle={({ nativeEvent }) => onSettle(nativeEvent.bounds)}
      onFailed={onFailed}
    >
      <Images images={icons} />
      <GeoJSONSource
        id="others"
        data={pointsAt(
          others.filter((place) => !isChosen(place)),
          ({ position, overtureId, name, kind }, order) => ({
            position,
            overtureId,
            name,
            kind,
            order,
          }),
        )}
        onPress={({ nativeEvent }) => {
          const id: unknown = nativeEvent.features[0]?.properties?.overtureId;
          const place = others.find(({ overtureId }) => overtureId === id);
          if (place) onChoose(place);
        }}
      >
        {/* Like any map, it leaves out the ones with no room, the least sure first. */}
        <Layer
          id="others"
          type="symbol"
          layout={{
            "symbol-sort-key": ["get", "order"],
            "icon-image": ["get", "kind"],
            // The pictures are three times as big, for a sharp screen.
            "icon-size": 1 / 3,
            "icon-padding": 9,
            "text-field": ["get", "name"],
            "text-font": ["Noto Sans Regular"],
            "text-size": 12,
            "text-max-width": 8,
            "text-anchor": "top",
            "text-offset": [0, 1.1],
            "text-optional": true,
          }}
          paint={{ ...words, "text-color": colours.muted, "text-halo-width": 1.4 }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="dots"
        data={pointsAt(dots, (place) => ({
          position: place.position,
          id: place.id,
          name: place.name,
          isBeen: "score" in place,
        }))}
        onPress={({ nativeEvent }) => {
          const id: unknown = nativeEvent.features[0]?.properties?.id;
          const place = dots.find((dot) => dot.id === id);
          if (place) onChoose(place);
        }}
      >
        <Layer
          id="dots"
          type="circle"
          paint={{
            "circle-radius": 6,
            "circle-color": ["case", ["get", "isBeen"], colours.accent, colours.highlight],
            "circle-stroke-width": 2,
            "circle-stroke-color": colours.background,
          }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="names"
        data={pointsAt([...(found ? [found] : []), ...named], (place) => ({
          position: place.position,
          name: place.name,
          isChosen: place === chosen,
          isFound: place === found,
        }))}
      >
        <Layer
          id="names"
          type="symbol"
          layout={{
            "symbol-sort-key": ["case", ["any", ["get", "isChosen"], ["get", "isFound"]], 0, 1],
            "text-field": ["get", "name"],
            "text-font": ["Noto Sans Bold"],
            "text-size": 13,
            "text-max-width": 9,
            "text-anchor": "top",
            // Below the pin, which is bigger for the chosen one.
            "text-offset": [
              "case",
              ["get", "isChosen"],
              ["literal", [0, 3]],
              ["get", "isFound"],
              ["literal", [0, 0.4]],
              ["literal", [0, 1.9]],
            ],
          }}
          paint={{ ...words, "text-halo-width": 1.8 }}
        />
      </GeoJSONSource>
      {pins.map((place) => {
        const been = "score" in place;
        return (
          <Marker
            key={place.id}
            id={place.id}
            lngLat={centreOf(place.position)}
            onPress={() => onChoose(place)}
            style={{ zIndex: isChosen(place) ? 2 : 1 }}
          >
            <View
              accessible
              accessibilityRole="button"
              accessibilityState={{ selected: isChosen(place) }}
              accessibilityLabel={`${place.name}, ${been ? `${place.score} out of 10` : "want to try"}`}
              style={styles.touch}
            >
              <View style={styles.pin}>
                <Pin place={place} isChosen={isChosen(place)} />
              </View>
            </View>
          </Marker>
        );
      })}
      {found ? (
        <Marker id="found" lngLat={centreOf(found.position)} anchor="bottom" style={{ zIndex: 3 }}>
          <View
            accessible
            accessibilityLabel={`${found.name}, the postcode you searched for`}
            style={{ alignItems: "center" }}
          >
            <View style={[styles.found, { backgroundColor: colours.ink }]}>
              <MapPin size={22} color={colours.background} strokeWidth={2.3} />
            </View>
            <View style={{ width: 3, height: 10, backgroundColor: colours.ink }} />
          </View>
        </Marker>
      ) : null}
      {chosen && !("id" in chosen) ? (
        <Marker
          key={chosen.overtureId}
          id={chosen.overtureId}
          lngLat={centreOf(chosen.position)}
          style={{ zIndex: 2 }}
        >
          <View style={styles.pin}>
            <KindMark kind={chosen.kind} size={52} />
          </View>
        </Marker>
      ) : null}
    </BaseMap>
  );
}

function Pin({ place, isChosen }: { place: Pinned; isChosen: boolean }) {
  const { colours } = useTheme();
  if (!("score" in place)) return <WantMark size={isChosen ? 56 : 42} />;
  const photo = isChosen ? photosOf(place)[0] : undefined;
  if (photo) {
    return (
      <View style={[styles.photo, { backgroundColor: colours.accent }]}>
        <Photo name={photo} kind={place.kind} style={{ width: 62, height: 62, borderRadius: 31 }} />
      </View>
    );
  }
  if (isChosen) return <ScoreCup score={place.score} size={66} />;
  return (
    <View
      style={[styles.score, { borderColor: colours.accent, backgroundColor: colours.background }]}
    >
      <Text weight={700} size={15} maxFontSizeMultiplier={1}>
        {String(place.score)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // A pin is smaller than a finger needs.
  touch: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  pin: { borderRadius: 35, boxShadow: "0 3px 12px rgba(8, 11, 20, 0.4)" },
  found: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  photo: { padding: 4, borderRadius: 35 },
  score: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
