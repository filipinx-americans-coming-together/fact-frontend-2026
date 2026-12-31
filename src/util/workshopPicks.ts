import type { WorkshopPick, WorkshopPickIds } from "@/hooks/api/useWorkshopPicks";

/** Title of the placeholder workshops that hold performers' tech time. */
export const TECH_TIME_TITLE = "tech-time";

/** Whether every required session has a saved pick that can still be used. */
export function picksAreReady(picks: WorkshopPick[], requiredSessions: number[]): boolean {
    return (
        requiredSessions.every((session) => picks.some((pick) => pick.session === session)) &&
        picks.every((pick) => !pick.problem)
    );
}

export function picksToIds(picks: WorkshopPick[]): WorkshopPickIds {
    return Object.fromEntries(picks.map((pick) => [`workshop_${pick.session}_id`, pick.workshop_id]));
}

/**
 * The ids chosen in the menus for `sessions`, or null if one is missing.
 * Only looks at the menus on screen, so a value left behind by a hidden one
 * (e.g. tech time after unticking "performer") is never sent.
 */
export function collectPickIds(formData: { [key: string]: any }, sessions: number[]): WorkshopPickIds | null {
    const ids: { [key: string]: string | number } = {};
    for (const session of sessions) {
        const value = formData[`workshop_${session}_id`];
        if (value === undefined || value === null || value === "" || Number(value) < 0) return null;
        ids[`workshop_${session}_id`] = value;
    }
    return ids;
}
