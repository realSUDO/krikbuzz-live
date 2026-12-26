"use client";

import { useEffect } from "react";
import { PROFILE_AVATARS } from "@krikbuzz/shared";

export function SwRegister() {
  useEffect(() => {
    // Hot-load the tiny cartoon avatar set (44 KB total) into browser memory on first paint
    // so Live Chat, Leaderboard, Signup, and Profile display avatars instantly with zero lag.
    if (typeof window !== "undefined") {
      for (const av of PROFILE_AVATARS) {
        const img = new window.Image();
        img.decoding = "async";
        img.src = av.src;
      }
    }

    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/serwist/sw.js", {
        scope: "/",
        updateViaCache: "none",
      })
      .catch((error) => {
        console.error("Service worker registration failed:", error);
      });
  }, []);

  return null;
}
