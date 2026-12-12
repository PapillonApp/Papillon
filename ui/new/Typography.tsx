import { useTheme } from "expo-router/react-navigation";
import React from "react";
import { Platform, Text, TextProps } from "react-native";
import { useFont } from "@/utils/theme/fonts";
import { TextStyle } from "react-native";

type VariantsName = "h1" | "h2" | "h3" | "h4" | "h5" | "title" | "action" | "body1" | "body2" | "caption" | "header"
type Weights = "light" | "regular" | "medium" | "semibold" | "bold"
type TypographyStyle = Omit<TextStyle, "lineHeight" | "fontFamily"> & {
  fontFamily: Weights;
  lineHeight: `${number}%`;
}
type Alignment = TextStyle["textAlign"];
type Color = TextStyle["color"] & ("textPrimary" | "textSecondary" | "primary");

export interface TypographyProps extends TextProps {
  variant?: VariantsName;
  color?: Color;
  align?: Alignment;
  weight?: Weights;
}

const VARIANTS: Record<VariantsName, TypographyStyle> = {
  "h1": {
    fontFamily: "bold",
    fontSize: 34,
    lineHeight: "120%"
  },
  "h2": {
    fontFamily: "bold",
    fontSize: 28,
    lineHeight: "120%"
  },
  "h3": {
    fontFamily: "bold",
    fontSize: 24,
    lineHeight: "120%"
  },
  "h4": {
    fontFamily: "bold",
    fontSize: 21,
    lineHeight: "130%"
  },
  "h5": {
    fontFamily: "bold",
    fontSize: 19,
    lineHeight: "130%"
  },
  "title": {
    fontFamily: "bold",
    fontSize: Platform.OS === "android" ? 18 : 17,
    lineHeight: "130%"
  },
  "action": {
    fontFamily: "medium",
    fontSize: 17,
    lineHeight: "140%"
  },
  "body1": {
    fontFamily: Platform.OS === "android" ? "semibold" : "medium",
    fontSize: 15,
    lineHeight: "140%"
  },
  "body2": {
    fontFamily: "medium",
    fontSize: 14,
    lineHeight: "140%"
  },
  "caption": {
    fontFamily: "medium",
    fontSize: 13,
    lineHeight: "140%",
    letterSpacing: 0.1
  },
  "header": {
    fontFamily: "medium",
    fontSize: 17,
    lineHeight: "140%"
  }
};

const fixLineHeight = (style?: TypographyStyle): TextStyle => {
  if (!style) { return {}; }
  if (style.lineHeight && style.fontSize) {
    return {
      ...style,
      lineHeight: (parseFloat(style.lineHeight) / 100) * style.fontSize,
    }
  }
  if (style.lineHeight && style.fontSize === undefined) throw new Error("You must specify the font size if you use lineHeight.");
  return {
    ...style,
    lineHeight: undefined,
  };
};
const parseColor = (color: Color): TextStyle["color"] => {
  const { colors: themeColors } = useTheme();

  switch (color) {
    case "textPrimary":
      return themeColors.text;
    case "textSecondary":
      return `${String(themeColors.text)}88`;
    case "primary":
      return themeColors.primary;
    default:
      return color;
  }
}


export default function Typography({ variant = "body1", color = "textPrimary", align = "left", weight, ...rest }: TypographyProps) {
  const font = useFont();

  const variantStyle = fixLineHeight(variant in VARIANTS ? VARIANTS[variant] : VARIANTS["body1"]);
  const textColor = parseColor(color);
  const textAlign = align;
  const textWeight = weight ? weight : variantStyle.fontFamily;

  return (
    <Text
      {...rest}
      style={[
        variantStyle,
        { color: textColor, textAlign, fontFamily: font(String(textWeight)) },
        rest.style
      ]}
    />
  );
}
