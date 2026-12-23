"use client";

import { useEffect, useState } from "react";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

export default function PushSetup({ initialDevices = 0 }: { initialDevices?: number }) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<string>("default");
  const [devices, setDevices] = useState(initialDevices);
  const [onThisDevice, setOnThisDevice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>("");
  const [isIOS, setIsIOS] = useState(false);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const ok = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(ok);
    if ("Notification" in window) setPermission(Notification.permission);
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIOS(ios);
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (window.navigator as unknown as { standalone?: boolean }).standalone === true);
    if (!ok) return;
    (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const ready = await navigator.serviceWorker.ready;
        const sub = await (ready.pushManager || reg.pushManager).getSubscription();
        setOnThisDevice(!!sub);
      } catch { /* ignore */ }
    })();
  }, []);

  async function enable() {
    setBusy(true); setMessage("");
    try {
      if (!("Notification" in window)) { setMessage("This browser does not support notifications."); return; }
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") { setMessage("Notification permission was not granted. Enable it in the browser site settings and try again."); return; }
      const keyRes = await fetch("/api/push/key", { cache: "no-store" });
      if (!keyRes.ok) { setMessage("Could not get the push key. Sign in again and retry."); return; }
      const { publicKey } = await keyRes.json() as { publicKey: string };
      await navigator.serviceWorker.register("/sw.js");
      const ready = await navigator.serviceWorker.ready;
      let sub = await ready.pushManager.getSubscription();
      if (!sub) {
        sub = await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      }
      const json = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys, userAgent: navigator.userAgent }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) { setMessage(data.error || "Could not register this device."); return; }
      setOnThisDevice(true);
      setDevices(Number(data.devices || 1));
      setMessage("This device is registered for mobile push notifications.");
    } catch (e) {
      setMessage(e instanceof Error ? `Could not enable notifications: ${e.message}` : "Could not enable notifications.");
    } finally { setBusy(false); }
  }

  async function disable() {
    setBusy(true); setMessage("");
    try {
      const ready = await navigator.serviceWorker.ready;
      const sub = await ready.pushManager.getSubscription();
      let endpoint = "";
      if (sub) { endpoint = sub.endpoint; await sub.unsubscribe(); }
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint }) });
      setOnThisDevice(false);
      setDevices(d => Math.max(0, d - (endpoint ? 1 : 0)));
      setMessage("This device was removed from push notifications.");
    } catch (e) {
      setMessage(e instanceof Error ? `Could not disable notifications: ${e.message}` : "Could not disable notifications.");
    } finally { setBusy(false); }
  }

  async function test() {
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      setMessage(data.message || (data.ok ? "Test notification sent." : "Test notification could not be sent."));
    } catch { setMessage("Could not send the test notification."); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3 text-[13px] text-slate-600">
      {supported === null && <p>Checking device support…</p>}
      {supported === false && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-amber-800">
          This browser does not support Web Push notifications. Use a current version of Chrome, Edge, Firefox, or install IHSPM as an app on Android or iPhone/iPad.
        </div>
      )}
      {supported && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${onThisDevice ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
              {onThisDevice ? "This device: registered" : "This device: not registered"}
            </span>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#1668b3]">Registered devices: {devices}</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">Permission: {permission}</span>
          </div>
          <p className="text-[12px] text-slate-500">
            Push notifications arrive when the app is closed or in the background, where the device and browser support it. Delivery is only marked as sent when the push service accepts the message.
          </p>
          {isIOS && !standalone && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[12px] text-blue-800">
              On iPhone and iPad, push notifications work only after you add IHSPM to the Home Screen and open it from the app icon.
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!onThisDevice ? (
              <button type="button" onClick={enable} disabled={busy} className="btn btn-primary btn-sm">{busy ? "Working…" : "Enable mobile notifications on this device"}</button>
            ) : (
              <button type="button" onClick={disable} disabled={busy} className="btn btn-ghost btn-sm">{busy ? "Working…" : "Disable on this device"}</button>
            )}
            <button type="button" onClick={test} disabled={busy} className="btn btn-ghost btn-sm">Send test notification</button>
          </div>
          {message && <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[12.5px] text-slate-700" role="status">{message}</div>}
        </>
      )}
    </div>
  );
}
