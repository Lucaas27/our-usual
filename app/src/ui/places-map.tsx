import {
  type CameraRef,
  type InitialViewState,
  type LngLatBounds,
  Marker,
} from "@maplibre/maplibre-react-native";
import { type RefObject, useState } from "react";
import { View } from "react-native";
import type { Place, Want } from "../places";
import { mapStart } from "../search-area";
import type { Position } from "../squares";
import { BaseMap } from "./base-map";
import { ScoreCup } from "./score-cup";
import { WantMark } from "./want-mark";

export type Pinned = (Place | Want) & { position: Position };

export const hasPosition = (place: Place | Want): place is Pinned => place.position !== undefined;

export const isWithin = ({ position }: Pinned, [west, south, east, north]: LngLatBounds) =>
  position.longitude >= west &&
  position.longitude <= east &&
  position.latitude >= south &&
  position.latitude <= north;

// Keeps pins clear of the heading above, and of the location button and sheet below.
const padding = { top: 150, right: 48, bottom: 144, left: 48 };

function viewOf(places: Pinned[]) {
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
export function showAll(camera: CameraRef | null, places: Pinned[]) {
  const view = viewOf(places);
  if (!view) return;
  if (view.bounds) camera?.fitBounds(view.bounds, { padding: view.padding, duration: 600 });
  else camera?.easeTo({ center: view.center, zoom: view.zoom, duration: 600 });
}

/** Scores for places you've been, and a bookmark for those you want to try. */
export function PlacesMap({
  places,
  chosen,
  onChoose,
  onSettle,
  onFailed,
  camera,
}: {
  places: Pinned[];
  /** The place in the sheet. Its pin is bigger, in colour, and on top. */
  chosen?: string;
  onChoose: (id: string) => void;
  onSettle: (bounds: LngLatBounds) => void;
  onFailed: (failed: boolean) => void;
  camera: RefObject<CameraRef | null>;
}) {
  const [start] = useState<InitialViewState>(
    () => viewOf(places) ?? { center: centreOf(mapStart()), zoom: 13 },
  );
  return (
    <BaseMap
      start={start}
      camera={camera}
      onSettle={({ nativeEvent }) => onSettle(nativeEvent.bounds)}
      onFailed={onFailed}
    >
      {places.map((place) => {
        const isChosen = place.id === chosen;
        const been = "score" in place;
        return (
          <Marker
            key={place.id}
            id={place.id}
            lngLat={centreOf(place.position)}
            onPress={() => onChoose(place.id)}
            style={{ zIndex: isChosen ? 2 : 1 }}
          >
            <View
              accessible
              accessibilityRole="button"
              accessibilityState={{ selected: isChosen }}
              accessibilityLabel={`${place.name}, ${been ? `${place.score} out of 10` : "want to try"}`}
              style={{ borderRadius: 33, boxShadow: "0 3px 12px rgba(8, 11, 20, 0.4)" }}
            >
              {been ? (
                <ScoreCup score={place.score} size={isChosen ? 66 : 52} quiet={!isChosen} />
              ) : (
                <WantMark size={isChosen ? 56 : 44} />
              )}
            </View>
          </Marker>
        );
      })}
    </BaseMap>
  );
}
