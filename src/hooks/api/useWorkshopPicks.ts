import { API_URL } from "@/util/constants";
import fetchWithCredentials from "@/util/fetchWithCredentials";
import { parseApiResponse } from "@/util/apiError";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** A workshop saved on the server before payment. */
export interface WorkshopPick {
    session: number;
    workshop_id: number;
    title: string;
    /** Why this pick can't be used any more (e.g. "X is full"), or null. */
    problem: string | null;
}

export interface WorkshopPickIds {
    workshop_1_id?: string | number;
    workshop_2_id?: string | number;
    workshop_3_id?: string | number;
}

interface SavedPicks {
    picks: WorkshopPick[];
    /** When the seat hold ends, on this device's clock. Null if not held. */
    holdEndsAt: number | null;
}

const ENDPOINT = `${API_URL}/registration/delegates/me/picks/`;
const NO_PICKS: WorkshopPick[] = [];

async function requestPicks(method: "GET" | "PUT", ids?: WorkshopPickIds): Promise<SavedPicks> {
    const response = await fetchWithCredentials({
        url: ENDPOINT,
        method,
        body: ids && JSON.stringify(ids),
    });

    const json = await parseApiResponse(response, ENDPOINT, method);
    return {
        picks: json.picks,
        holdEndsAt: json.hold_seconds_left > 0 ? Date.now() + json.hold_seconds_left * 1000 : null,
    };
}

/**
 * The logged-in delegate's saved picks, and a way to replace them. Saving
 * holds the seats for a while; saving the same picks again restarts the hold.
 * Keyed by email so a second person on a shared computer never sees the
 * first person's picks. Runs once the email is known.
 */
export function useWorkshopPicks(email: string | undefined) {
    const queryClient = useQueryClient();
    const queryKey = ["workshop-picks", email];

    const { data, isLoading } = useQuery({
        queryKey,
        queryFn: () => requestPicks("GET"),
        enabled: !!email,
        retry: 0,
        // Check for picks that filled up on every visit, not every 15 minutes.
        staleTime: 0,
        // A pick can fill up while its owner is paying. Refetching when they
        // tab back from their bank would hide the checkout mid-payment.
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
    });

    const {
        mutate: savePicks,
        isPending: isSaving,
        error: saveError,
    } = useMutation({
        mutationFn: (ids: WorkshopPickIds) => requestPicks("PUT", ids),
        onSuccess: (saved) => queryClient.setQueryData(queryKey, saved),
        // Usually a seat that just went: refresh which ones are left.
        onError: () => {
            queryClient.invalidateQueries({ queryKey });
            queryClient.invalidateQueries({ queryKey: ["registration-counts"] });
        },
    });

    return {
        picks: data?.picks ?? NO_PICKS,
        holdEndsAt: data?.holdEndsAt ?? null,
        isLoading,
        savePicks,
        isSaving,
        saveError,
    };
}
