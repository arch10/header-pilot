import { useCallback, useEffect, useRef, useState } from 'react';

export function useDebouncedField(
  externalValue: string,
  commit: (value: string) => void,
  delay = 300,
) {
  const [local, setLocal] = useState(externalValue);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    // A pending timer means the user typed on while this value was being saved.
    if (timer.current === null) setLocal(externalValue);
  }, [externalValue]);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const onChange = (value: string) => {
    setLocal(value);
    cancel();
    timer.current = setTimeout(() => {
      timer.current = null;
      commitRef.current(value);
    }, delay);
  };

  const flush = () => {
    if (timer.current === null) return;
    cancel();
    commitRef.current(local);
  };

  return { local, onChange, flush };
}
