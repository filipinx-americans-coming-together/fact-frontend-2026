import type { WorkshopPick } from "@/hooks/api/useWorkshopPicks";
import { TECH_TIME_TITLE } from "@/util/workshopPicks";

interface SavedPicksPanelProps {
    picks: WorkshopPick[];
    onChange: () => void;
}

/** Replaces the workshop menus on the register page once picks are saved. */
export default function SavedPicksPanel({ picks, onChange }: SavedPicksPanelProps) {
    return (
        <div
            className="w-full max-w-md mx-auto flex flex-col items-center gap-3 text-center p-4 rounded-lg"
            style={{ border: "1px solid var(--hairline-on-light)" }}
        >
            <p className="font-bold" role="status">Your workshops are saved</p>
            <ul className="text-sm flex flex-col gap-1">
                {picks.map((pick) => (
                    <li key={pick.session}>
                        <b>Session {pick.session}:</b>{" "}
                        {pick.title === TECH_TIME_TITLE ? "Performer Tech Time" : pick.title}
                    </li>
                ))}
            </ul>
            <p className="text-sm text-[var(--ink-on-light-dim)]">
                You can leave this page and come back to them. Your seats aren&apos;t reserved until your payment goes through.
            </p>
            <button type="button" onClick={onChange} className="text-sm underline hover:text-[var(--violet-800)]">
                Change workshops
            </button>
        </div>
    );
}
