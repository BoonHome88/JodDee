import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/mitr/thai-300.css";
import "@fontsource/mitr/thai-400.css";
import "@fontsource/mitr/thai-500.css";
import "@fontsource/mitr/thai-600.css";
import "@fontsource/mitr/latin-300.css";
import "@fontsource/mitr/latin-400.css";
import "@fontsource/mitr/latin-500.css";
import "@fontsource/mitr/latin-600.css";
import App from "./App";
import { PrefsProvider } from "./lib/prefs";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode><PrefsProvider><App /></PrefsProvider></React.StrictMode>
);

// PWA: offline app shell. Only in production builds.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* non-fatal */ });
  });
}
