import nextConfig from "@alphatv/eslint-config/next";

export default [
  {
    ignores: [
      "next-env.d.ts",
      ".next/**",
      "node_modules/**",
      "postcss.config.js",
      "tailwind.config.ts",
    ],
  },
  ...nextConfig,
];
