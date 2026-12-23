import type { SnowBank } from "./bank";

/** The element that collects snow, in viewport coordinates. */
export interface Ledge {
  x: number;
  y: number;
  bottom: number;
  /** Its last width, which the balls on it are placed by. */
  width: number;
  bank: SnowBank | null;
}

/** What every part of the snow needs to know; the engine keeps it current. */
export interface World {
  width: number;
  height: number;
  ground: SnowBank;
  ledge: Ledge;
}

/** Runs at full speed for a while: something is about to move. */
export type Wake = (ms?: number) => void;

export const GRAVITY = 1800;
/** Room above the ledge for a snowman. */
export const LEDGE_ROOM = 190;

export const random = (min: number, max: number) => min + Math.random() * (max - min);
export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
export const areaOf = (r: number) => Math.PI * r * r;

export const overLedge = ({ ledge }: World, x: number) =>
  ledge.bank !== null && x > ledge.x && x < ledge.x + ledge.bank.width;
