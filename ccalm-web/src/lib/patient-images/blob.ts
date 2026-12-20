import { getToken } from "@/lib/api";

export type PatientImageBlobKind = "thumb" | "file";

const urls = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const decoded = new Set<string>();

function cacheKey(id: number, kind: PatientImageBlobKind) {
  return `${kind}:${id}`;
}

async function fetchPatientImageUrl(id: number, kind: PatientImageBlobKind) {
  const token = getToken();
  const res = await fetch(`/api/patient-images/${id}/${kind}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("load failed");
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function peekPatientImageUrl(id: number, kind: PatientImageBlobKind) {
  return urls.get(cacheKey(id, kind)) ?? null;
}

export function peekDecodedPatientImageUrl(
  id: number,
  kind: PatientImageBlobKind,
) {
  const key = cacheKey(id, kind);
  if (!decoded.has(key)) return null;
  return urls.get(key) ?? null;
}

export function loadPatientImageUrl(id: number, kind: PatientImageBlobKind) {
  const key = cacheKey(id, kind);
  const ready = urls.get(key);
  if (ready) return Promise.resolve(ready);
  const existing = pending.get(key);
  if (existing) return existing;
  const next = fetchPatientImageUrl(id, kind)
    .then((url) => {
      urls.set(key, url);
      pending.delete(key);
      return url;
    })
    .catch((error) => {
      pending.delete(key);
      throw error;
    });
  pending.set(key, next);
  return next;
}

export async function decodeImageUrl(url: string) {
  const image = new Image();
  image.src = url;
  if (typeof image.decode === "function") {
    await image.decode();
    return;
  }
  if (image.complete && image.naturalWidth > 0) return;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("decode failed"));
  });
}

export async function loadAndDecodePatientImage(
  id: number,
  kind: PatientImageBlobKind,
) {
  const key = cacheKey(id, kind);
  const url = await loadPatientImageUrl(id, kind);
  if (decoded.has(key)) return url;
  await decodeImageUrl(url);
  decoded.add(key);
  return url;
}

export function forgetPatientImage(id: number) {
  for (const kind of ["thumb", "file"] as const) {
    const key = cacheKey(id, kind);
    const ready = urls.get(key);
    urls.delete(key);
    pending.delete(key);
    decoded.delete(key);
    if (ready) URL.revokeObjectURL(ready);
  }
}
