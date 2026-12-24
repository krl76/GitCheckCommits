import { useCallback, useEffect, useRef, useState } from "react";

/*
  The "success" state of the primitive spec (§5.6): a short-lived flag (900ms
  by default) used to flash a check mark after an action completes. The timer
  is cleared on unmount and on repeated triggers.
*/
export function useTransientFlag(duration = 900): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const timer = useRef<number | null>(null);

  const trigger = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    setOn(true);
    timer.current = window.setTimeout(() => {
      setOn(false);
      timer.current = null;
    }, duration);
  }, [duration]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  return [on, trigger];
}
