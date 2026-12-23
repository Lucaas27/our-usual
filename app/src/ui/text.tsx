import { Text as NativeText, type TextProps } from "react-native";
import { useTheme } from "../theme";

const fonts = {
  400: "Onest_400Regular",
  500: "Onest_500Medium",
  600: "Onest_600SemiBold",
  700: "Onest_700Bold",
};

type Props = TextProps & {
  size?: number;
  weight?: keyof typeof fonts;
  colour?: string;
};

export function Text({ size = 16, weight = 400, colour, style, ...rest }: Props) {
  const { colours } = useTheme();
  return (
    <NativeText
      maxFontSizeMultiplier={size >= 24 ? 1.3 : 1.6}
      {...rest}
      style={[
        {
          fontFamily: fonts[weight],
          fontSize: size,
          color: colour ?? colours.ink,
          letterSpacing: size >= 24 ? size * -0.035 : size >= 17 ? size * -0.015 : 0,
        },
        style,
      ]}
    />
  );
}
