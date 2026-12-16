import { defineConfig } from "eslint/config";
import next from "eslint-config-next";
import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default defineConfig([
  {
    ignores: [
      ".next/**",
      ".next-dev/**",
      "out/**",
      "android/**",
      "android-*/**",
      "scripts/**",
      ".github/**",
      "public/**",
      "dist/**",
    ],
  },
  {
    extends: [...next],
    rules: {
      "react-hooks/static-components": "off",
      "react-hooks/use-memo": "off",
      "react-hooks/void-use-memo": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/memo-dependencies": "off",
      "react-hooks/incompatible-library": "off",
      "react-hooks/immutability": "off",
      "react-hooks/globals": "off",
      "react-hooks/refs": "off",
      "react-hooks/memoized-effect-dependencies": "off",
      "react-hooks/exhaustive-effect-dependencies": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/no-deriving-state-in-effects": "off",
      "react-hooks/error-boundaries": "off",
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-render": "off",
      "react-hooks/unsupported-syntax": "off",
      "react-hooks/config": "off",
      "react-hooks/gating": "off",
      "react-hooks/component-hook-factories": "off",
    },
  },
  firebaseRulesPlugin.configs["flat/recommended"],
]);

