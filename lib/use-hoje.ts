"use client";

import { useEffect, useState } from "react";
import { diaIsoSP } from "./fuso";

/** Today in São Paulo, read again when the tab comes back and when the day turns. */
export function useHojeSP(inicial?: string): string {
  const [hoje, setHoje] = useState(() => inicial ?? diaIsoSP(Date.now()));
  useEffect(() => {
    const ver = () => setHoje(diaIsoSP(Date.now()));
    const relogio = setInterval(ver, 60_000);
    window.addEventListener("focus", ver);
    document.addEventListener("visibilitychange", ver);
    return () => {
      clearInterval(relogio);
      window.removeEventListener("focus", ver);
      document.removeEventListener("visibilitychange", ver);
    };
  }, []);
  return hoje;
}
