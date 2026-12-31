import { API_URL } from "@/util/constants";
import fetchWithCredentials from "@/util/fetchWithCredentials";
import { parseApiResponse } from "@/util/apiError";
import { DelegateData, RegistrationData, UserData } from "@/util/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export interface registrationProps {
    f_name: string;
    l_name: string;
    email: string;
    workshop_1_id: string | number;
    workshop_2_id: string | number;
    /** Left out when Session 3 is closed. */
    workshop_3_id?: string | number;
}

async function fetchRegister(props: registrationProps): Promise<{
    user: UserData;
    delegate: DelegateData;
    registration: RegistrationData[];
}> {
    const endpoint = `${API_URL}/registration/delegates/`;

    // request
    const response = await fetchWithCredentials({
        url: endpoint,
        method: "POST",
        body: JSON.stringify(props),
    });

    const json = await parseApiResponse(response, endpoint, "POST");

    // user data
    const userData = json.user[0];
    const formattedUser: UserData = {
        id: userData.pk,
        first_name: userData.fields.first_name,
        last_name: userData.fields.last_name,
        email: userData.fields.email,
    };

    // delegate data
    const delegateData = json.delegate[0];
    const formattedDelegate: DelegateData = {
        id: delegateData.pk,
        pronouns: delegateData.fields.pronouns,
        year: delegateData.fields.year,
        school: delegateData.fields.school,
    };

    // registration data
    const registrationData = json.registration;
    const formattedRegistration: RegistrationData[] = [];

    for (let i = 0; i < registrationData.length; i++) {
        const formatted: RegistrationData = {
            delegate: registrationData[i].fields.delegate,
            workshop: registrationData[i].fields.workshop,
        };

        formattedRegistration.push(formatted);
    }

    return {
        user: formattedUser,
        delegate: formattedDelegate,
        registration: formattedRegistration,
    };
}

export function useRegister() {
    const queryClient = useQueryClient();

    const {
        data,
        error,
        isPending,
        mutate: register,
        isSuccess,
    } = useMutation({
        mutationFn: (props: registrationProps) => {
            return fetchRegister(props);
        },

        onSuccess: (data) => queryClient.setQueryData(["active-user"], data),
        // A saved pick may have filled up; reload them so the page can say which.
        onError: () => queryClient.invalidateQueries({ queryKey: ["workshop-picks"] }),
    });

    return { data, error, isPending, register, isSuccess };
}
