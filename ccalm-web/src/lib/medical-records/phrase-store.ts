import * as React from "react";

import { api } from "@/lib/api";
import {
  FIELD_PHRASES,
  type PhraseField,
  type PhraseGroup,
} from "./field-phrases";

export type PhraseOverrides = Partial<Record<PhraseField, PhraseGroup[]>>;

type PhraseStoreState = {
  overrides: PhraseOverrides;
  loaded: boolean;
};

let state: PhraseStoreState = { overrides: {}, loaded: false };
let loading: Promise<PhraseOverrides> | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(next: PhraseStoreState) {
  state = next;
  for (const listener of listeners) listener();
}

async function fetchPhrases(): Promise<PhraseOverrides> {
  const result = await api<{ phrases: PhraseOverrides }>(
    "GET",
    "/medical-phrases",
  );
  const overrides = result.phrases ?? {};
  emit({ overrides, loaded: true });
  return overrides;
}

export function loadPhrases(): Promise<PhraseOverrides> {
  if (state.loaded) return Promise.resolve(state.overrides);
  if (!loading) {
    loading = fetchPhrases()
      .catch(() => state.overrides)
      .finally(() => {
        emit({ ...state, loaded: true });
        loading = null;
      });
  }
  return loading;
}

export function usePhraseStore(): PhraseStoreState {
  const snapshot = React.useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
  React.useEffect(() => {
    if (!snapshot.loaded) void loadPhrases();
  }, [snapshot.loaded]);
  return snapshot;
}

export function useFieldPhraseGroups(
  field?: string,
): PhraseGroup[] | undefined {
  const { overrides } = usePhraseStore();
  if (!field) return undefined;
  const key = field as PhraseField;
  return overrides[key] ?? FIELD_PHRASES[key];
}

export async function saveFieldPhrases(
  field: PhraseField,
  groups: PhraseGroup[],
): Promise<PhraseGroup[]> {
  const result = await api<{ field: PhraseField; groups: PhraseGroup[] }>(
    "PUT",
    `/medical-phrases/${field}`,
    { groups },
  );
  const saved = result.groups ?? groups;
  emit({
    overrides: { ...state.overrides, [field]: saved },
    loaded: true,
  });
  return saved;
}
