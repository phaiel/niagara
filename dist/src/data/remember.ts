import { useCallback, useState } from 'react';

/** A choice kept in this browser. A private window that refuses storage keeps it for the visit. */
export function useRemembered<T extends string>(
  name: string,
  options: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return options.find((option) => option === localStorage.getItem(name)) ?? fallback;
    } catch {
      return fallback;
    }
  });
  const choose = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(name, next);
      } catch {
        // Nothing to do: the choice still holds until the page closes.
      }
    },
    [name],
  );
  return [value, choose];
}
