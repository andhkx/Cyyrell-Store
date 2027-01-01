"use client";

let swPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function ensureServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  if (!swPromise) {
    swPromise = navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .catch(() => null);
  }
  return swPromise;
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  try {
    const perm = await Notification.requestPermission();
    if (perm === "granted") await ensureServiceWorker();
    return perm === "granted";
  } catch {
    return false;
  }
}

export async function notifyUser(title: string, body: string, url = "/", tag?: string) {
  try {
    if (typeof window === "undefined") return;
    const fire = async () => {
      if (Notification.permission !== "granted") return;
      const reg = await ensureServiceWorker();
      const opts: NotificationOptions = {
        body,
        icon: "/assets/Jester Project.png",
        badge: "/assets/Jester Project.png",
        tag: tag ?? title,
        data: { url },
      };
      if (reg) await reg.showNotification(title, opts);
      else new Notification(title, opts);
    };
    if (document.visibilityState === "hidden" || !document.hasFocus()) {
      await fire();
    }
  } catch {
    // notifications are best-effort
  }
}

export async function fireNotification(title: string, body: string, url = "/", tag?: string) {
  try {
    if (typeof window === "undefined") return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await ensureServiceWorker();
    const opts: NotificationOptions = {
      body,
      icon: "/assets/Jester Project.png",
      tag: tag ?? title,
      data: { url },
    };
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {
    // best-effort
  }
}

export function isChimeMuted(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem("cyy_chime_muted") === "1";
}

export function setChimeMuted(muted: boolean) {
  if (typeof window === "undefined") return;
  localStorage.setItem("cyy_chime_muted", muted ? "1" : "0");
  window.dispatchEvent(new Event("cyy-chime-muted"));
}

let audioCtx: AudioContext | null = null;

/** Soft two-note chime via Web Audio API (no external mp3). */
export function playChime() {
  try {
    if (typeof window === "undefined" || isChimeMuted()) return;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtx) audioCtx = new Ctor();
    const ctx = audioCtx;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const notes = [
      { f: 880, t: 0 },
      { f: 1174.66, t: 0.16 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = n.f;
      gain.gain.setValueAtTime(0.0001, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.12, now + n.t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + 0.5);
    }
  } catch {
    // best-effort
  }
}
