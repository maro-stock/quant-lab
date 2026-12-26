import { CurrencyMode } from '../types/backtest';

export function formatPct(val: number, digits = 2, showSign = false): string {
  if (!Number.isFinite(val)) return '-';
  const sign = showSign && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}%`;
}

export function formatNum(val: number, digits = 2): string {
  if (!Number.isFinite(val)) return '-';
  return val.toFixed(digits);
}

export function formatKrwCompact(val: number, currency: CurrencyMode = 'KRW'): string {
  if (!Number.isFinite(val)) return '-';
  if (currency === 'USD') {
    const abs = Math.abs(val);
    const sign = val < 0 ? '-' : '';
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
    return `${sign}$${abs.toFixed(0)}`;
  }
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 100_000_000) {
    const eok = Math.floor(abs / 100_000_000);
    const man = Math.round((abs % 100_000_000) / 10_000);
    return man > 0 ? `${sign}${eok}억 ${man.toLocaleString()}만` : `${sign}${eok}억`;
  }
  if (abs >= 10_000) {
    return `${sign}${Math.round(abs / 10_000).toLocaleString()}만 원`;
  }
  return `${sign}${Math.round(abs).toLocaleString()}원`;
}

export function formatKrwExact(val: number): string {
  if (!Number.isFinite(val)) return '-';
  return `${Math.round(val).toLocaleString()}원`;
}

export function formatRecoveryDays(days: number, isUnderwater: boolean): string {
  if (days <= 0) return '0일';
  const suffix = isUnderwater ? '+' : '';
  if (days >= 365) {
    const y = (days / 365.25).toFixed(1);
    return `${Math.round(days).toLocaleString()}일${suffix} (${y}년)`;
  }
  return `${Math.round(days).toLocaleString()}일${suffix}`;
}

export function downsampleIndices(length: number, maxPoints = 320): number[] {
  if (length <= maxPoints) {
    return Array.from({ length }, (_, i) => i);
  }
  const step = (length - 1) / (maxPoints - 1);
  const idxs: number[] = [];
  for (let i = 0; i < maxPoints; i++) {
    idxs.push(Math.round(i * step));
  }
  idxs[0] = 0;
  idxs[idxs.length - 1] = length - 1;
  return Array.from(new Set(idxs));
}

export function downsampleSeries<T>(arr: T[], maxPoints = 320): T[] {
  const idxs = downsampleIndices(arr.length, maxPoints);
  return idxs.map((i) => arr[i]);
}
