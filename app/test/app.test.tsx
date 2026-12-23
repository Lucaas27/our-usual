import { fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";

const open = (initialUrl: string) => renderRouter("./src/app", { initialUrl });

it("lists places you've been to, best first, and the ones to try in their own tab", async () => {
  await open("/");
  expect(await screen.findByText("Noodle Arch")).toBeOnTheScreen();
  expect(screen.queryByText("Copper Loaf")).toBeNull();
  await fireEvent.press(screen.getByRole("tab", { name: "Want to try" }));
  expect(screen.getByText("Copper Loaf")).toBeOnTheScreen();
  expect(screen.queryByText("Noodle Arch")).toBeNull();
});

it("switches to the map, which credits the map makers", async () => {
  await open("/");
  await fireEvent.press(await screen.findByRole("button", { name: "Map" }));
  expect(screen.getByText(/OpenStreetMap/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Copper Loaf, want to try" })).toBeOnTheScreen();
});

it("opens a place from the list", async () => {
  await open("/");
  await fireEvent.press(await screen.findByText("Tile Street Coffee"));
  expect(screen).toHavePathname("/place/tile-street-coffee");
  expect(screen.getByText("Flat white by the window.")).toBeOnTheScreen();
});

it("says so when a place isn't on the list", async () => {
  await open("/place/nowhere");
  expect(await screen.findByText("This place isn’t on your list")).toBeOnTheScreen();
});

it("lets you pick one score, and is honest that saving isn't built", async () => {
  await open("/log");
  await fireEvent.press(await screen.findByRole("button", { name: "7" }));
  await fireEvent.press(screen.getByRole("button", { name: "9" }));
  expect(screen.getByRole("button", { name: "9" })).toBeSelected();
  expect(screen.getByRole("button", { name: "7" })).not.toBeSelected();
  expect(screen.getByRole("button", { name: "Saving isn’t ready yet" })).toBeDisabled();
});
