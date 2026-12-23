"use client";

import { useEffect } from "react";

/** Registers the IHSPM service worker so the app is installable and can receive push notifications. */
export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => { /* service worker is optional */ });
  }, []);
  return null;
}
