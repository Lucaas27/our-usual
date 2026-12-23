import { Camera, Map } from "@maplibre/maplibre-react-native";
import { StyleSheet } from "react-native";
import { useTheme } from "../theme";

const manchester: [number, number] = [-2.2426, 53.4808];

// Pins arrive with real places, which know where they are. A name typed by hand doesn't.
export function PlacesMap() {
  const { isDark } = useTheme();
  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={`https://tiles.openfreemap.org/styles/${isDark ? "dark" : "positron"}`}
      logo={false}
      attribution={false}
      compass={false}
    >
      <Camera initialViewState={{ center: manchester, zoom: 13 }} />
    </Map>
  );
}
