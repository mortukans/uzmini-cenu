// Uzmini Cenu — "Tirgus" theme for React Native / Expo.
// Generated from tokens.json. Points = dp. Light is the default; dark swaps neutrals only.
import { useColorScheme } from 'react-native';

export const accent = {
  "yellow": "#FFD534",
  "blue": "#2F4BFF",
  "onBlue": "#FFFFFF",
  "pink": "#FF3D7F",
  "pinkDeep": "#C21F5B",
  "heat": "#FF7A59",
  "lever": "#FF4D5E",
  "leverStick": "#D9D2FF",
  "inkOnAccent": "#17132E"
} as const;
export const score = {
  "good": {
    "fill": "#00B67A",
    "textLight": "#007A52",
    "textDark": "#3DE0A4",
    "rule": "error <= 10 %"
  },
  "ok": {
    "fill": "#FF9F1C",
    "textLight": "#A85A00",
    "textDark": "#FFB84D",
    "rule": "error <= 25 %"
  },
  "bad": {
    "fill": "#FF4D5E",
    "textLight": "#C81E3A",
    "textDark": "#FF7A88",
    "rule": "error > 25 %"
  }
} as const;
export const category = {
  "auto": "#8FD3FF",
  "flats": "#FF9EBB",
  "houses": "#7FE3C0",
  "all": "#FF9F1C"
} as const;

const light = {
  "bg": "#FFD534",
  "paper": "#FFFFFF",
  "soft": "#FFF3BF",
  "ink": "#17132E",
  "mute": "#5B5673",
  "line": "#17132E",
  "dots": "rgba(23,19,46,0.10)",
  "scrim": "rgba(23,19,46,0.55)"
};
const dark = {
  "bg": "#14112B",
  "paper": "#231F47",
  "soft": "#2E2958",
  "ink": "#FFFFFF",
  "mute": "#B9B4D6",
  "line": "#07050F",
  "dots": "rgba(255,255,255,0.07)",
  "scrim": "rgba(23,19,46,0.55)"
};
export type Neutrals = typeof light;
export const neutrals = { light, dark };

export const fonts = {
  display: 'Unbounded_900Black',
  text400: 'Onest_400Regular',
  text500: 'Onest_500Medium',
  text700: 'Onest_700Bold',
  mono500: 'JetBrainsMono_500Medium',
  mono700: 'JetBrainsMono_700Bold',
} as const;

// Load once in App.tsx:
// const [loaded] = useFonts({
//   Unbounded_900Black: require('./assets/fonts/Unbounded_900Black.ttf'),
//   Onest_400Regular: require('./assets/fonts/Onest_400Regular.ttf'),
//   Onest_500Medium: require('./assets/fonts/Onest_500Medium.ttf'),
//   Onest_700Bold: require('./assets/fonts/Onest_700Bold.ttf'),
//   JetBrainsMono_500Medium: require('./assets/fonts/JetBrainsMono_500Medium.ttf'),
//   JetBrainsMono_700Bold: require('./assets/fonts/JetBrainsMono_700Bold.ttf'),
// });

export const space = {
  "xxs": 4,
  "xs": 8,
  "sm": 12,
  "md": 16,
  "lg": 24,
  "xl": 32,
  "gutter": 18
} as const;
export const radius = {
  "chipKey": 12,
  "key": 16,
  "button": 20,
  "card": 22,
  "hero": 28,
  "sheet": 30,
  "phoneCorner": 44,
  "pill": 999
} as const;
export const border = {
  "default": 2.5,
  "heavy": 3,
  "chip": 2
} as const;
export const shadowOffset = { sm: 2, md: 3, lg: 4, hero: 6, arcade: 8 } as const;
export const motion = {
  "easing": {
    "standard": [
      0.2,
      0.9,
      0.3,
      1.05
    ],
    "out": [
      0.2,
      0.8,
      0.2,
      1
    ],
    "overshoot": [
      0.3,
      1.6,
      0.5,
      1
    ],
    "slam": [
      0.3,
      1.4,
      0.5,
      1
    ]
  },
  "spring": {
    "tag": {
      "damping": 8,
      "stiffness": 120,
      "mass": 1
    },
    "reel": {
      "damping": 14,
      "stiffness": 220,
      "mass": 1
    },
    "sheet": {
      "damping": 20,
      "stiffness": 260,
      "mass": 1
    }
  },
  "durationMs": {
    "press": 80,
    "reelStep": 320,
    "stamp": 450,
    "sticker": 400,
    "stickerStagger": 180,
    "receiptPrint": 1400,
    "sheet": 350,
    "countUp": 900
  }
} as const;

/** Score band from relative error in percent (0–100+). Colour follows the error, not the points. */
export function band(errorPct: number): 'good' | 'ok' | 'bad' {
  return errorPct <= 10 ? 'good' : errorPct <= 25 ? 'ok' : 'bad';
}

/** Theme hook: user setting ('light' | 'dark' | 'system') wins over the OS. */
export function useTheme(setting: 'light' | 'dark' | 'system' = 'light') {
  const os = useColorScheme();
  const mode = setting === 'system' ? (os ?? 'light') : setting;
  const n = mode === 'dark' ? dark : light;
  return { mode, ...n, accent, score, category, fonts, space, radius, border, shadowOffset, motion };
}
