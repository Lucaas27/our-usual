import { render, screen } from "@testing-library/react-native";
import { ThemeProvider, useTheme } from "../src/theme";
import { Text } from "../src/ui/text";

function Shown() {
  return <Text>{useTheme().isDark ? "dark" : "light"}</Text>;
}

it.each([
  { look: undefined, shown: "dark" },
  { look: "light", shown: "light" },
] as const)("shows $shown when the look is $look", async ({ look, shown }) => {
  await render(
    <ThemeProvider initialLook={look}>
      <Shown />
    </ThemeProvider>,
  );
  expect(screen.getByText(shown)).toBeOnTheScreen();
});
