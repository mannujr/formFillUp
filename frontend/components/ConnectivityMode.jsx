"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

const ConnectivityModeContext = createContext(null);
const STORAGE_KEY = "solar_connectivity_mode";

export function ConnectivityModeProvider({ children }) {
  const [mode, setModeState] = useState("online");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const savedMode = localStorage.getItem(STORAGE_KEY);
    if (savedMode === "offline" || savedMode === "online") setModeState(savedMode);
    setReady(true);
  }, []);

  const setMode = useCallback((nextMode) => {
    localStorage.setItem(STORAGE_KEY, nextMode);
    setModeState(nextMode);
  }, []);

  const toggleMode = useCallback(() => {
    setMode(mode === "online" ? "offline" : "online");
  }, [mode, setMode]);

  return (
    <ConnectivityModeContext.Provider value={{ mode, isOffline: mode === "offline", ready, setMode, toggleMode }}>
      {children}
    </ConnectivityModeContext.Provider>
  );
}

export function useConnectivityMode() {
  const context = useContext(ConnectivityModeContext);
  if (!context) throw new Error("useConnectivityMode must be used within ConnectivityModeProvider");
  return context;
}
