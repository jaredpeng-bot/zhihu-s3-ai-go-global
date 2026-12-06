import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/noto-sans-sc/chinese-simplified-400.css";
import "./styles.css";
import "./refinements.css";
import "./onboarding.css";
import "./workspaces-v3.css";
import App from "./App";
import { ErrorBoundary } from "./components/error-boundary";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
