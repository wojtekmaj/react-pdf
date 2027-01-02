'use client';

import { useRef } from 'react';

/** Caches the value for one `source`, so a changed source gets a new value. */
export default function useCachedValue<T>(getter: () => T, source: unknown): () => T {
  const ref = useRef<{ source: unknown; value: T } | undefined>(undefined);

  const current = ref.current;

  if (current && current.source === source) {
    return () => current.value;
  }

  return () => {
    const value = getter();

    ref.current = { source, value };

    return value;
  };
}
