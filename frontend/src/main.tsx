import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ModeProvider } from "./lib/mode";
import { I18nProvider } from "./lib/i18n";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <I18nProvider>
      <ModeProvider>
        <BrowserRouter basename={import.meta.env.DEV ? "/" : "/app"}>
          <App />
        </BrowserRouter>
      </ModeProvider>
    </I18nProvider>
  </React.StrictMode>
);
