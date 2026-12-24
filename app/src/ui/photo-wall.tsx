import { View } from "react-native";
import { photosOf, usePlaces } from "../places";
import { Photo } from "./photo";
import { Saucers } from "./rim";

const columns = 3;
const rows = 2;

/** Some of the person's own photos, side by side. Too few to fill it, and one takes the whole space. */
export function PhotoWall() {
  const photos = usePlaces().flatMap(photosOf);
  if (photos.length === 0) return <Saucers />;
  if (photos.length < columns * rows) return <Photo name={photos[0]!} style={{ flex: 1 }} />;
  return (
    <View style={{ flex: 1, gap: 2 }}>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={{ flex: 1, flexDirection: "row", gap: 2 }}>
          {photos.slice(row * columns, (row + 1) * columns).map((name) => (
            <Photo key={name} name={name} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}
