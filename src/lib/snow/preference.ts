import { useSyncExternalStore } from "react";
import { isHolidaySeason } from "./season";

const STORAGE_KEY = "snow";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const listeners = new Set<() => void>();
/** Keeps the toggle working for the visit when storage is blocked. */
let sessionChoice: string | null = null;

/** Calls back just after every midnight, as the season may start or end. */
function onNewDay(callback: () => void) {
  let timer = 0;
  const wait = () => {
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    );
    timer = window.setTimeout(() => {
      callback();
      wait();
    }, midnight.getTime() - now.getTime() + 1000);
  };
  wait();
  return () => window.clearTimeout(timer);
}

function subscribe(listener: () => void) {
  const motion = window.matchMedia(REDUCED_MOTION);
  listeners.add(listener);
  motion.addEventListener("change", listener);
  window.addEventListener("storage", listener);
  // Timers stop while a device sleeps, so look again when the tab comes back.
  document.addEventListener("visibilitychange", listener);
  const stopWaiting = onNewDay(listener);
  return () => {
    listeners.delete(listener);
    motion.removeEventListener("change", listener);
    window.removeEventListener("storage", listener);
    document.removeEventListener("visibilitychange", listener);
    stopWaiting();
  };
}

function storedChoice(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return sessionChoice;
  }
}

/** On by default, off by default for reduced motion; an explicit choice wins. */
function isSnowOn(): boolean {
  if (!isHolidaySeason()) return false;
  const choice = storedChoice();
  if (choice) return choice === "on";
  return !window.matchMedia(REDUCED_MOTION).matches;
}

export function setSnow(on: boolean) {
  sessionChoice = on ? "on" : "off";
  try {
    window.localStorage.setItem(STORAGE_KEY, sessionChoice);
  } catch {
    // Storage is blocked: the choice lasts for this visit only.
  }
  listeners.forEach((listener) => listener());
}

const onServer = () => false;

export function useSnowOn(): boolean {
  return useSyncExternalStore(subscribe, isSnowOn, onServer);
}

export function useHolidaySeason(): boolean {
  return useSyncExternalStore(subscribe, () => isHolidaySeason(), onServer);
}
