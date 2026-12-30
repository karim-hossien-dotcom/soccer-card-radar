import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/.next/**", "**/node_modules/**", "**/next-env.d.ts", "**/public/**", "**/.turbo/**", ".claude/**"] },
  {
    files: ["apps/**/src/**/*.{ts,tsx}", "packages/*/src/**/*.ts"],
    ignores: ["**/*.test.ts"],
    extends: [tseslint.configs.base],
    plugins: { "react-hooks": reactHooks },
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      "no-empty": "error",
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
    },
  },
  {
    files: ["packages/shared/src/**/*.ts", "apps/dashboard/src/app/{api,collection,grading,snipe}/**/*.{ts,tsx}", "apps/dashboard/src/lib/{vault*,value*,won,grading,comp-evidence,snapshot}.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-syntax": ["error",
        { selector: "LogicalExpression[operator='??'][right.value=0]:not([left.callee.property.name='get'])", message: "Missing data is not 0. Keep it null and show it as unknown (numberOrNull in packages/shared/src/number.ts)." },
        { selector: "LogicalExpression[operator='||'][right.value=0]", message: "Missing or unreadable data is not 0. Use numberOrNull (packages/shared/src/number.ts) and handle null." },
      ],
    },
  },
);
