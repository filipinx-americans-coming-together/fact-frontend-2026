import type { WorkshopPick } from "@/hooks/api/useWorkshopPicks";
import { useSecondsLeft } from "@/hooks/useHold";
import { TECH_TIME_TITLE } from "@/util/workshopPicks";

/** When to start offering more time, in seconds. */
const ENDING_SOON = 3 * 60;

interface SavedPicksPanelProps {
    picks: WorkshopPick[];
    onChange: () => void;
    /**
     * "held": seats are reserved until holdEndsAt. "ended": they were, but
     * time ran out. "paid": no timer, because there's nothing left to pay.
     */
    hold: "held" | "ended" | "paid";
    holdEndsAt: number | null;
    /** Holds the same seats again from now. */
    onHoldAgain: () => void;
    isHolding: boolean;
    errorMessage?: string;
}

function Countdown({ endsAt, onHoldAgain, isHolding }: { endsAt: number; onHoldAgain: () => void; isHolding: boolean }) {
    const left = useSecondsLeft(endsAt);
    const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;

    return (
        <>
            <p className="text-sm">
                Pay within <span role="timer" className="font-bold tabular-nums">{time}</span> to keep them.
            </p>
            {left <= ENDING_SOON && (
                <div role="status" className="flex flex-col items-center gap-2">
                    <p className="text-sm text-red-600">Your hold is about to end.</p>
                    <button type="button" onClick={onHoldAgain} disabled={isHolding} className="pill pill--ink">
                        {isHolding ? "Adding time..." : "I need more time"}
                    </button>
                </div>
            )}
        </>
    );
}

/** Replaces the workshop menus on the register page once picks are saved. */
export default function SavedPicksPanel({
    picks,
    onChange,
    hold,
    holdEndsAt,
    onHoldAgain,
    isHolding,
    errorMessage,
}: SavedPicksPanelProps) {
    const title = { held: "Your seats are held", ended: "Your seats are no longer held", paid: "Your workshops are saved" };

    return (
        <div
            className="w-full max-w-md mx-auto flex flex-col items-center gap-3 text-center p-4 rounded-lg"
            style={{ border: "1px solid var(--hairline-on-light)" }}
        >
            <p className="font-bold" role="status">{title[hold]}</p>
            <ul className="text-sm flex flex-col gap-1">
                {picks.map((pick) => (
                    <li key={pick.session}>
                        <b>Session {pick.session}:</b>{" "}
                        {pick.title === TECH_TIME_TITLE ? "Performer Tech Time" : pick.title}
                    </li>
                ))}
            </ul>
            {hold === "held" && holdEndsAt !== null && (
                <Countdown endsAt={holdEndsAt} onHoldAgain={onHoldAgain} isHolding={isHolding} />
            )}
            {hold === "ended" && (
                <>
                    <p className="text-sm">
                        We saved your workshops, but other people can take the seats now. Hold them again to open checkout.
                    </p>
                    <button type="button" onClick={onHoldAgain} disabled={isHolding} className="pill pill--ink">
                        {isHolding ? "Holding..." : "Hold my seats again"}
                    </button>
                </>
            )}
            {errorMessage && <p role="alert" className="text-sm text-red-600">{errorMessage}</p>}
            <button type="button" onClick={onChange} className="text-sm underline hover:text-[var(--violet-800)]">
                Change workshops
            </button>
        </div>
    );
}
