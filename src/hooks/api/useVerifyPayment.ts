import { API_URL } from "@/util/constants";
import fetchWithCredentials from "@/util/fetchWithCredentials";
import { parseApiResponse } from "@/util/apiError";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export interface VerifyPaymentResult {
    payment_status: string;
    ticket_type: string;
    /** The backend registered the delegate for their saved workshops. */
    registered: boolean;
    /** Why it couldn't, e.g. "X is full". Null if there was nothing to register. */
    registration_problem: string | null;
}

async function fetchVerifyPayment(orderId: string): Promise<VerifyPaymentResult> {
    const endpoint = `${API_URL}/registration/verify-payment/`;

    const response = await fetchWithCredentials({
        url: endpoint,
        method: "POST",
        body: JSON.stringify({ order_id: orderId }),
    });

    return parseApiResponse(response, endpoint, "POST");
}

export function useVerifyPayment() {
    const queryClient = useQueryClient();

    const {
        data,
        error,
        isPending,
        mutate: verifyPayment,
        mutateAsync: verifyPaymentAsync,
        isSuccess,
    } = useMutation({
        mutationFn: (orderId: string) => fetchVerifyPayment(orderId),
        onSuccess: (result) => {
            queryClient.invalidateQueries({ queryKey: ["delegate-status"] });
            // Registered: load the new registrations. Not registered: reload
            // the picks, so the page can say which one filled up.
            queryClient.invalidateQueries({ queryKey: [result.registered ? "active-user" : "workshop-picks"] });
        },
    });

    return { data, error, isPending, verifyPayment, verifyPaymentAsync, isSuccess };
}
