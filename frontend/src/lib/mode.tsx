import * as React from "react";

export type PanelMode = "simple" | "advanced";
const KEY = "dashify_mode";
const Ctx = React.createContext<{ mode: PanelMode; setMode: (m: PanelMode) => void }>({ mode: "advanced", setMode: () => {} });

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = React.useState<PanelMode>(() => {
    const v = localStorage.getItem(KEY);
    return v === "simple" ? "simple" : "advanced";
  });
  const setMode = (m: PanelMode) => { localStorage.setItem(KEY, m); setModeState(m); };
  return <Ctx.Provider value={{ mode, setMode }}>{children}</Ctx.Provider>;
}
export const useMode = () => React.useContext(Ctx);
