import { FlatCompat } from "@eslint/eslintrc";
import { dirname } from "path";
import { fileURLToPath } from "url";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  // Build output, generated test bundles/screenshots and the browser-test fixtures (throwaway
  // mocks bundled by esbuild) aren't app source.
  { ignores: [".next/**", "node_modules/**", "tests/artifacts/**", "tests/*-fixture.tsx", "next-env.d.ts", "tsconfig.tsbuildinfo"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  // CommonJS helper scripts use require() by definition.
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
];

export default config;
