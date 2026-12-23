// The real map needs a phone, so tests get plain views in its place.
jest.mock("@maplibre/maplibre-react-native", () => {
  const { View } = jest.requireActual("react-native");
  return { Map: View, Marker: View, Camera: () => null };
});
