import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function bytes(n: number, digits = 1): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  return `${(n / Math.pow(1024, i)).toFixed(i === 0 ? 0 : digits)} ${units[i]}`;
}

export function bps(n: number): string {
  return `${bytes(n)}/s`;
}

export function pct(n: number): string {
  return `${Math.round(n)}%`;
}

export function ago(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  const en = typeof document !== "undefined" && document.documentElement.lang === "en";
  if (s < 60) return en ? `${s}s ago` : `${s} сек назад`;
  if (s < 3600) return en ? `${Math.floor(s / 60)}m ago` : `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return en ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 3600)} ч назад`;
  return en ? `${Math.floor(s / 86400)}d ago` : `${Math.floor(s / 86400)} дн назад`;
}

export type VolumeUnit = "auto" | "MB" | "GB" | "TB";
export function volume(n: number, unit: VolumeUnit): string {
  if (unit === "auto") return bytes(n);
  const div = unit === "MB" ? 1024 ** 2 : unit === "GB" ? 1024 ** 3 : 1024 ** 4;
  return `${(n / div).toFixed(2)} ${unit}`;
}
