import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  {
    files: [
      "app/components/AuthShell.tsx",
      "app/components/DashboardAssistant.tsx",
      "app/components/QuickTransactionForm.tsx",
      "app/investments/page.tsx",
      "app/page.tsx",
      "app/settings/ai/page.tsx",
      "app/transactions/page.tsx",
    ],
    rules: {
      // These existing hydration/data-loading flows reconcile client state in effects.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  {
    files: ["app/components/DashboardManagementCards.tsx"],
    rules: {
      // The date input minimum is intentionally evaluated against the current day at render time.
      "react-hooks/purity": "off",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
  ]),
]);
