import { useEffect, useState } from "react";

const secondsUntil = (endsAt: number) => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));

/** Whether a seat hold is still running. Re-renders once, when it ends. */
export function useIsHeld(endsAt: number | null): boolean {
    const [, rerender] = useState(0);

    useEffect(() => {
        if (endsAt === null || endsAt <= Date.now()) return;
        const timer = setTimeout(() => rerender((n) => n + 1), endsAt - Date.now() + 50);
        return () => clearTimeout(timer);
    }, [endsAt]);

    return endsAt !== null && Date.now() < endsAt;
}

/** Seconds left on a hold, updated every second. */
export function useSecondsLeft(endsAt: number): number {
    const [, rerender] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => rerender((n) => n + 1), 1000);
        return () => clearInterval(timer);
    }, [endsAt]);

    return secondsUntil(endsAt);
}
