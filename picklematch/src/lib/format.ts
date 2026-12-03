const DAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
const DAYS_LONG = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
const pad = (n: number) => String(n).padStart(2, '0');

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function dayLabel(iso: string | Date) {
  const d = new Date(iso);
  const today = startOfDay(new Date());
  const diff = Math.round((startOfDay(d).getTime() - today.getTime()) / 86400000);
  if (diff === 0) return 'Dnes';
  if (diff === 1) return 'Zítra';
  if (diff === -1) return 'Včera';
  return `${DAYS[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.`;
}

export const timeLabel = (iso: string | Date) => {
  const d = new Date(iso);
  return `${d.getHours()}:${pad(d.getMinutes())}`;
};

export const whenLabel = (iso: string | Date) => `${dayLabel(iso)} ${timeLabel(iso)}`;

export const longDate = (iso: string | Date) => {
  const d = new Date(iso);
  return `${DAYS_LONG[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}`;
};

export const level = (n: number | string | null | undefined, digits = 2) =>
  n === null || n === undefined ? '–' : Number(n).toFixed(digits).replace('.', ',');

export const delta = (n: number | string) => {
  const v = Number(n);
  const s = Math.abs(v).toFixed(3).replace('.', ',');
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : `±${s}`;
};

export const levelRange = (min: number | null, max: number | null) => {
  if (min == null && max == null) return 'Všechny úrovně';
  if (min != null && max != null) return `${level(min, 1)}–${level(max, 1)}`;
  if (min != null) return `od ${level(min, 1)}`;
  return `do ${level(max, 1)}`;
};

export const formatName = (f: string) => (f === 'singles' ? 'Dvouhra' : 'Čtyřhra');

export const gamesText = (games: number[][] | null | undefined) =>
  (games || []).map((g) => `${g[0]}:${g[1]}`).join(', ');

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');

export const relTime = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'teď';
  if (s < 3600) return `před ${Math.floor(s / 60)} min`;
  if (s < 86400) return `před ${Math.floor(s / 3600)} h`;
  return dayLabel(iso);
};

export const plural = (n: number, one: string, few: string, many: string) =>
  n === 1 ? one : n >= 2 && n <= 4 ? few : many;
