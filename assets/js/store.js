// 만들기 → 편집기로 결과를 넘기는 저장소 (이 브라우저의 IndexedDB, 서버 없음)
const DB = 'fp-map-site', OS = 'maps';
function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function put(key, value) {
  const db = await open();
  return new Promise((res, rej) => { const t = db.transaction(OS, 'readwrite'); t.objectStore(OS).put(value, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
}
export async function get(key) {
  const db = await open();
  return new Promise((res, rej) => { const q = db.transaction(OS).objectStore(OS).get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
