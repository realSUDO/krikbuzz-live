"use client";

import { useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { initSoundUnlockListeners } from "@/lib/sound";

export function MotionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    return initSoundUnlockListeners();
  }, []);

  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
