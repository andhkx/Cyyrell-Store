"use client";

type AndroidNotifyBridge = {
  notificationPermission: () => string;
  requestNotificationPermission: () => void;
  notify: (title: string, body: string, url: string, tag: string) => void;
};

declare global {
  interface Window {
    CyyrellAndroid?: AndroidNotifyBridge;
  }
}

function androidBridge(): AndroidNotifyBridge | null {
  if (typeof window === "undefined") return null;
  return window.CyyrellAndroid ?? null;
}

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
  const bridge = androidBridge();
  if (bridge) {
    const perm = bridge.notificationPermission();
    return perm === "granted" || perm === "denied" ? perm : "default";
  }
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<boolean> {
  const bridge = androidBridge();
  if (bridge) {
    if (bridge.notificationPermission() === "granted") return true;
    try {
      bridge.requestNotificationPermission();
    } catch {
      return false;
    }
    for (let i = 0; i < 40; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (bridge.notificationPermission() === "granted") return true;
    }
    return bridge.notificationPermission() === "granted";
  }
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
      const bridge = androidBridge();
      if (bridge) {
        if (bridge.notificationPermission() === "granted") {
          bridge.notify(title, body, url, tag ?? title);
        }
        return;
      }
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const reg = await ensureServiceWorker();
      const opts: NotificationOptions = {
        body,
        icon: "/assets/icon-192.png",
        badge: "/assets/icon-192.png",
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
    const bridge = androidBridge();
    if (bridge) {
      if (bridge.notificationPermission() === "granted") {
        bridge.notify(title, body, url, tag ?? title);
      }
      return;
    }
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await ensureServiceWorker();
    const opts: NotificationOptions = {
      body,
      icon: "/assets/icon-192.png",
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

export type ChimeKind = "user" | "admin";

const SOUND_FILES: Record<ChimeKind, string> = {
  user: "/assets/sounds/notif-user.wav",
  admin: "/assets/sounds/notif-admin.wav",
};

const audioCache: Partial<Record<ChimeKind, HTMLAudioElement>> = {};

let audioCtx: AudioContext | null = null;

/** Fallback chime sintetis kalau file audio belum bisa diputar. */
function playSynthChime(kind: ChimeKind) {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  if (!audioCtx) audioCtx = new Ctor();
  const ctx = audioCtx;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const now = ctx.currentTime;
  const notes =
    kind === "user"
      ? [
          { f: 1046.5, t: 0, d: 0.45 },
          { f: 1318.5, t: 0.09, d: 0.45 },
          { f: 1568.0, t: 0.18, d: 0.5 },
          { f: 2093.0, t: 0.28, d: 0.55 },
        ]
      : [
          { f: 784.0, t: 0, d: 0.35 },
          { f: 1174.66, t: 0.14, d: 0.4 },
          { f: 784.0, t: 0.36, d: 0.35 },
          { f: 1174.66, t: 0.47, d: 0.45 },
        ];
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === "user" ? "sine" : "triangle";
    osc.frequency.value = n.f;
    gain.gain.setValueAtTime(0.0001, now + n.t);
    gain.gain.exponentialRampToValueAtTime(0.12, now + n.t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + n.t);
    osc.stop(now + n.t + n.d + 0.05);
  }
}

/** Putar suara notifikasi — user dan admin punya nada berbeda. */
export function playChime(kind: ChimeKind = "user") {
  try {
    if (typeof window === "undefined" || isChimeMuted()) return;
    let audio = audioCache[kind];
    if (!audio) {
      audio = new Audio(SOUND_FILES[kind]);
      audio.preload = "auto";
      audio.volume = 0.8;
      audioCache[kind] = audio;
    }
    audio.currentTime = 0;
    const p = audio.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        try {
          playSynthChime(kind);
        } catch {
          // best-effort
        }
      });
    }
  } catch {
    try {
      playSynthChime(kind);
    } catch {
      // best-effort
    }
  }
}
