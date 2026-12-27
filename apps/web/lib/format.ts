const time = (date: Date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** "today at 9:14", "yesterday at 18:02", or "12 Jan at 11:30". */
export function formatWhen(iso: string) {
  const date = new Date(iso);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (date >= start) return `today at ${time(date)}`;
  start.setDate(start.getDate() - 1);
  if (date >= start) return `yesterday at ${time(date)}`;
  return `${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} at ${time(date)}`;
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export const formatSeconds = (seconds: number) =>
  seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** A file name as a title. */
export const displayName = (fileName: string) => fileName.replace(/\.pdf$/i, '').replace(/_+/g, ' ');
