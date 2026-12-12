import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import "./assets/styles/styles.css";
import "./assets/styles/dark-theme.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
