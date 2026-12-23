/**
 * Next.js instrumentation hook: starts a server-side background worker so scheduled and
 * automated communications run even when no browser is open. Runs every 60 seconds.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as unknown as { __ihspm_worker?: boolean };
  if (g.__ihspm_worker) return;
  g.__ihspm_worker = true;

  const tick = async () => {
    try {
      const { runCommunicationEngine } = await import("./lib/comm-engine");
      await runCommunicationEngine(true);
    } catch (e) { console.error("communication worker", e); }
    try {
      const { runAutomations } = await import("./lib/automations");
      runAutomations();
    } catch (e) { console.error("automation worker", e); }
  };

  setTimeout(() => { void tick(); }, 4000);
  const iv = setInterval(() => { void tick(); }, 60_000);
  if (typeof iv.unref === "function") iv.unref();
  console.log("[IHSPM] Communication and automation worker started.");
}
