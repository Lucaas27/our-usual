import { render, screen } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { ThemeProvider, useTheme } from "../src/theme";
import { Text } from "../src/ui/text";

function Shown() {
  return <Text>{useTheme().isDark ? "dark" : "light"}</Text>;
}

it.each([
  { look: undefined, phone: "light", shown: "dark" },
  { look: "light", phone: "dark", shown: "light" },
  { look: "match-phone", phone: "light", shown: "light" },
  { look: "match-phone", phone: "dark", shown: "dark" },
] as const)("shows $shown when the look is $look and the phone is $phone", async (example) => {
  jest.spyOn(ReactNative, "useColorScheme").mockReturnValue(example.phone);
  await render(
    <ThemeProvider initialLook={example.look}>
      <Shown />
    </ThemeProvider>,
  );
  expect(screen.getByText(example.shown)).toBeOnTheScreen();
});
