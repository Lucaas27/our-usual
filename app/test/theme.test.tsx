import { render, screen } from "@testing-library/react-native";
import { ThemeProvider, useTheme } from "../src/theme";
import { growth, Text } from "../src/ui/text";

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

it("lets text grow to twice its size, and headings to no less than that", () => {
  for (const size of [11, 14, 16, 18]) expect(growth(size)).toBe(2);
  for (const size of [20, 22, 24, 30, 38]) expect(size * growth(size)).toBeGreaterThanOrEqual(36);
});
