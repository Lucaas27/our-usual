import { manchester } from "../search-area";
import { BaseMap } from "./base-map";

export function PlacesMap() {
  return <BaseMap start={{ center: [manchester.longitude, manchester.latitude], zoom: 13 }} />;
}
