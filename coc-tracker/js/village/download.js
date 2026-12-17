// File-name and download helpers for exports.

/** Lower-case, letters/digits/hyphens only, so names are safe on every platform. */
export function safeFileName(...parts) {
  return parts
    .filter((p) => p != null && p !== '')
    .join('-')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function villageFileName(village, date = new Date()) {
  const day = date.toISOString().slice(0, 10);
  return `${safeFileName('coc-village', village.player.name || 'village', `th${village.townHall}`, day)}.json`;
}

export function downloadJSON(filename, data) {
  const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
