/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ["./base.js", "plugin:@next/next/recommended"],
  plugins: ["react", "react-hooks"],
  rules: {
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "warn",
  },
  settings: {
    react: { version: "detect" },
  },
};
