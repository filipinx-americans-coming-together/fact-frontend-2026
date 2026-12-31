"use client";

import FormContainer from "@/components/formatting/FormContainer";
import SchoolSelect from "@/components/ui/SchoolSelect";
import Select from "@/components/ui/Select";
import TextInput from "@/components/ui/TextInput";
import WorkshopSelect from "@/components/ui/WorkshopSelect";

import { registrationProps, useRegister } from "@/hooks/api/useRegister";
import { Suspense, useEffect, useRef, useState } from "react";

import { useRequestEmailVerification } from "@/hooks/api/useRequestEmailVerification";
import { useVerifyEmail } from "@/hooks/api/useVerifyEmail";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import RegPageContainer from "@/components/formatting/RegPageContainer";
import Script from "next/script";
import LinkButton from "@/components/ui/LinkButton";
import LoadingCircle from "@/components/icons/LoadingCircle";
import { useUser } from "@/hooks/api/useUser";
import { useVerifyPayment, type VerifyPaymentResult } from "@/hooks/api/useVerifyPayment";
import InteractiveButton from "@/components/ui/InteractiveButton";
import { PiArrowElbowRightDownBold } from "react-icons/pi";
import { API_URL } from "@/util/constants";
import { useDelegateStatus } from "@/hooks/api/useDelegateStatus";
import { useUiucPromoCode } from "@/hooks/api/useUiucPromoCode";
import { ApiError, getErrorCode } from "@/util/apiError";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { useWorkshopsTech } from "@/hooks/api/useWorkshops";
import EventbriteCheckout from "@/components/ui/EventbriteCheckout";
import TicketTypeChoice, { isWorkshopsOnly } from "@/components/ui/TicketTypeChoice";
import UiucCodeInstructions from "@/components/ui/UiucCodeInstructions";
import FlowSteps from "@/components/ui/FlowSteps";
import EmailHelpNote from "@/components/ui/EmailHelpNote";
import ExistingOrderPanel, { DifferentEmailOrderLink } from "@/components/ui/ExistingOrderPanel";
import { useFindMyOrder } from "@/hooks/api/useFindMyOrder";
import { NO_WORKSHOPS_TICKET_TYPE, wrongTicketMessage } from "@/util/tickets";
import { useRegistrationFlag } from "@/hooks/api/useRegistrationFlag";
import { useWorkshopPicks } from "@/hooks/api/useWorkshopPicks";
import { useIsHeld } from "@/hooks/useHold";
import SavedPicksPanel from "@/components/ui/SavedPicksPanel";
import { collectPickIds, picksAreReady, picksToIds, TECH_TIME_TITLE } from "@/util/workshopPicks";

export default function Register() {
    return (
        <Suspense fallback={<div className="mx-auto w-fit p-4"><LoadingCircle /></div>}>
            <RegisterForm />
        </Suspense>
    );
}

const WORKSHOP_EVENT_ID = "2001126216382";
const BUNDLE_EVENT_ID = "2001120979719";
// The Bundle ticket class is hidden on Eventbrite and only revealed by this
// code; the same event's Variety Show Only ticket is revealed by VSHOWONLY
// on /variety-show instead.
const BUNDLE_PROMO_CODE = "BUNDLE";

// Saved in place of an order ID when Eventbrite's callback didn't include one.
const UNKNOWN_ORDER_ID = "unknown";
const UNKNOWN_ORDER_MESSAGE =
    "We have received your payment! Don't purchase again. Contact FACT IT with the order number from your Eventbrite confirmation email.";

function orderStorageKey(email: string) {
    return `fact-eventbrite-order:${email}`;
}

const performerOptions = [
    { label: "FASO Kumantayo", value: "0", session: 0 }, // session 1
    { label: "PSA Harana", value: "1", session: 0 },
    { label: "Purple Cakes", value: "2", session: 0 },
    { label: "FIA Modern", value: "3", session: 1 }, // session 2
    { label: "PSA Barkada", value: "4", session: 2 }, // session 3
    { label: "PSA Lumaya", value: "5", session: 2 },
];

function RegisterForm() {
    const { register, isSuccess, isPending, error } = useRegister();
    const { user, isLoading, error : userError } = useUser();
    const { flag: workshop3Full, isLoading: workshop3FullLoading } = useRegistrationFlag("workshop-3-full");
    const { flag: newReg } = useRegistrationFlag("new-registration");
    const { verifyPaymentAsync, isPending: verifyPending } = useVerifyPayment();
    const { status: delegateStatus, isLoading: delegateStatusLoading } = useDelegateStatus();
    const {
        getPromoCode,
        data: promoCodeResult,
        isPending: promoCodePending,
        error: promoCodeError,
    } = useUiucPromoCode();
    const searchParams = useSearchParams();
    const uiucError = searchParams.get("uiuc_error");
    const [isPerformer, setIsPerformer] = useState(false);
    const [performerSession, setPerformerSession] = useState<{[key: string]: any}>({ performer_id: "-1" });
    const {techTimes, isLoading: techTimesLoading, error: techTimesError} = useWorkshopsTech();
    // orderId is set the moment Eventbrite reports a completed order and is
    // never cleared by a failed verification — once it exists the checkout
    // is locked, so nobody is ever shown a second checkout after paying.
    const [orderId, setOrderId] = useState<string | null>(null);
    // Eventbrite reported a completed order but its callback had no order
    // ID. The delegate still paid, so checkout locks the same way; FACT IT
    // verifies them by hand from their Eventbrite confirmation email.
    const [orderIdUnknown, setOrderIdUnknown] = useState(false);
    const [savedOrderChecked, setSavedOrderChecked] = useState(false);
    const [paymentVerified, setPaymentVerified] = useState(false);
    const [verifiedTicketType, setVerifiedTicketType] = useState<string | null>(null);
    const [clientError, setClientError] = useState<string | null>(null);
    const [clientErrorCode, setClientErrorCode] = useState<string | undefined>(undefined);
    // The delegate's own Workshops Only / Bundle pick. Performers are always
    // Workshops Only (see isWorkshopsOnly), without overwriting this pick, so
    // unticking "performer" brings their earlier choice back.
    const [ticketType, setTicketType] = useState(false);
    const workshopsOnly = isWorkshopsOnly(isPerformer, ticketType);
    const currentTicketType = workshopsOnly ? "workshop" : "bundle";
    const userEmail: string | undefined = user?.user?.email;
    const isPaid = paymentVerified || delegateStatus?.payment_status === "paid";
    const paidTicketType = verifiedTicketType ?? delegateStatus?.ticket_type ?? null;
    const hasNoWorkshopsTicket = isPaid && paidTicketType === NO_WORKSHOPS_TICKET_TYPE;
    const checkoutLocked = isPaid || orderId !== null || orderIdUnknown;
    // Workshop orders already placed with this account's email (masked hints
    // only). Any lookup failure leaves this empty: checkout is never blocked.
    const { orders: existingOrders, isLoading: existingOrdersLoading } = useFindMyOrder(
        !!userEmail && !delegateStatusLoading && delegateStatus?.payment_status !== "paid"
    );
    const { picks, holdEndsAt, isLoading: picksLoading, savePicks, isSaving, saveError } = useWorkshopPicks(userEmail);
    const [showCheckoutAnyway, setShowCheckoutAnyway] = useState(false);
    const [linkError, setLinkError] = useState<string | null>(null);
    // Don't mount checkout until we know whether this delegate already paid
    // (backend status), already has an order saved in this browser, or
    // already bought one with this email on Eventbrite.
    const checkoutReady =
        savedOrderChecked && !delegateStatusLoading && !existingOrdersLoading && !picksLoading && !workshop3FullLoading;
    const showExistingOrders = existingOrders.length > 0 && !showCheckoutAnyway;

    // Workshops are saved on the server before checkout opens, so paying and
    // then losing the page can't lose them.
    const performerActSession: number | undefined = isPerformer
        ? performerOptions.find((opt) => opt.value === performerSession.performer_id)?.session
        : undefined;
    const session3Open = workshop3Full?.value !== true;
    const pickerSessions = session3Open || performerActSession === 2 ? [1, 2, 3] : [1, 2];
    const [editingPicks, setEditingPicks] = useState(false);
    const [pickError, setPickError] = useState<string | null>(null);
    // Agreed before saving, so always before paying. Saved picks mean they
    // already agreed.
    const [agreedToTerms, setAgreedToTerms] = useState(false);
    const picksReady = picksAreReady(picks, session3Open ? [1, 2, 3] : [1, 2]);
    const showPicker = !picksReady || editingPicks;
    // Checkout is only usable while the seats are held for them.
    const isHeld = useIsHeld(holdEndsAt);
    const canPay = !showPicker && isHeld;
    // Once open, checkout stays mounted and is only hidden: unmounting it
    // would throw away a payment in progress (see EventbriteCheckout).
    const [checkoutOpened, setCheckoutOpened] = useState(false);
    const pickDefault = (session: number) => {
        const pick = picks.find((p) => p.session === session);
        return pick && !pick.problem && pick.title !== TECH_TIME_TITLE ? pick.workshop_id.toString() : undefined;
    };

    const router = useRouter();
    const [formData, setFormData] = useState<{ [key: string]: any }>({
        workshop_1_id: -1,
        workshop_2_id: -1,
        workshop_3_id: -1,
        discount: "",
        code: "",
    });

    useEffect(() => {
        if (isSuccess || user?.registration?.length) {
            if (userEmail) {
                try {
                    localStorage.removeItem(orderStorageKey(userEmail));
                } catch {}
            }
            router.push("/my-fact/dashboard");
        }
    }, [isSuccess, user])

    // Restore an order placed earlier (reload, closed tab, failed verify) so
    // the checkout stays locked instead of inviting a second purchase.
    useEffect(() => {
        if (!userEmail) return;
        if (!orderId) {
            try {
                const saved = localStorage.getItem(orderStorageKey(userEmail));
                if (saved === UNKNOWN_ORDER_ID) setOrderIdUnknown(true);
                else if (saved) setOrderId(saved);
            } catch {}
        }
        setSavedOrderChecked(true);
    }, [userEmail]);

    useEffect(() => {
        if (picksReady && isHeld) setCheckoutOpened(true);
        if (picks.length) setAgreedToTerms(true);
        // Performers get a different ticket, so remember that after a reload.
        if (picks.some((pick) => pick.title === TECH_TIME_TITLE)) setIsPerformer(true);
    }, [picks, picksReady, isHeld]);

    const handleSavePicks = () => {
        const ids = collectPickIds(formData, pickerSessions);
        if (isPerformer && performerActSession === undefined) {
            setPickError("Select your Variety Show act.");
            return;
        }
        if (!ids) {
            setPickError("Pick a workshop for each session.");
            return;
        }
        if (!agreedToTerms) {
            setPickError("Agree to the terms and conditions.");
            return;
        }
        setPickError(null);
        savePicks(ids, { onSuccess: () => setEditingPicks(false) });
    };

    // An order this browser saw but never got confirmed (closed tab, dropped
    // connection) is retried once on the next visit.
    const verifyStarted = useRef(false);
    useEffect(() => {
        if (checkoutReady && !isPaid && orderId && !verifyStarted.current) verifyOrder(orderId);
    }, [checkoutReady, isPaid, orderId]);

    // Verifies the order server-side (POST /registration/verify-payment/)
    // — payment_status is never set by anything the browser says, only by
    // the backend confirming the order with Eventbrite itself, which also
    // registers the delegate for their saved workshops. A failure
    // here does NOT reopen checkout: the order ID is kept and verification
    // is retried when the delegate presses Register.
    // linking: the delegate typed in an existing order number instead of
    // checking out here. It only counts as their order once verified, and a
    // failure shows the backend's reason next to the order-number input.
    const verifyOrder = async (id: string, linking = false): Promise<VerifyPaymentResult | null> => {
        verifyStarted.current = true;
        try {
            const result = await verifyPaymentAsync(id);
            if (linking) setOrderId(id);
            setPaymentVerified(true);
            setVerifiedTicketType(result.ticket_type);
            if (result.ticket_type === NO_WORKSHOPS_TICKET_TYPE) {
                setClientError(wrongTicketMessage(id));
                return null;
            }
            // Once registered, the refreshed user sends them to the dashboard.
            if (!result.registered && result.registration_problem) {
                setClientError(
                    `We have received your payment! Don't purchase again. ${result.registration_problem}. ` +
                    `Check your workshops above, then press "Register".`
                );
            }
            return result;
        } catch (e: any) {
            if (linking) {
                setLinkError(e?.message || "Could not verify that order with Eventbrite.");
                return null;
            }
            setClientError(
                `We have received your payment! Don't purchase again. Press "Register" to retry, ` +
                `or contact FACT IT with Order #${id}. ` +
                `Reason: ${e?.message || "Could not verify your payment with Eventbrite."}`
            );
            setClientErrorCode(e instanceof ApiError ? e.code : undefined);
            return null;
        }
    };

    const handleOrderComplete = (orderData: any) => {
        const rawId = orderData?.orderId ?? orderData?.order_id;

        if (!rawId) {
            setOrderIdUnknown(true);
            if (userEmail) {
                try {
                    localStorage.setItem(orderStorageKey(userEmail), UNKNOWN_ORDER_ID);
                } catch {}
            }
            // The locked "Payment Received" panel already shows the message.
            setClientError(null);
            setClientErrorCode(undefined);
            return;
        }

        const id = String(rawId);
        setOrderId(id);
        if (userEmail) {
            try {
                localStorage.setItem(orderStorageKey(userEmail), id);
            } catch {}
        }
        setClientError(null);
        setClientErrorCode(undefined);
        verifyOrder(id);
    };

    // Links an order bought earlier (on Eventbrite directly, another device,
    // or another email) through the same verify-payment path as checkout.
    const handleLinkOrder = (id: string) => {
        setLinkError(null);
        setClientError(null);
        setClientErrorCode(undefined);
        verifyOrder(id, true);
    };
    useEffect(() => {
        if (userError) {
            router.push("/my-fact/login")
        }
    }, [userError, user])
    
    useEffect(() => {
        if (newReg?.value === false && delegateStatus?.payment_status !== "paid") {
            router.push("/my-fact/dashboard")
        }
    }, [newReg, delegateStatus])

    return (
        <RegPageContainer pageTitle="Register for FACT">

            <FormContainer
                submitText="Register"
                formName="registerForm"
                onSubmit={async () => {
                    setClientError(null);
                    setClientErrorCode(undefined);

                    if (hasNoWorkshopsTicket) {
                        setClientError(wrongTicketMessage(orderId));
                        return;
                    }

                    if (!isPaid) {
                        if (!orderId && orderIdUnknown) {
                            setClientError(UNKNOWN_ORDER_MESSAGE);
                            return;
                        }
                        if (!orderId) {
                            setClientError(
                                showPicker
                                    ? "Save your workshops, then complete checkout before continuing"
                                    : "Complete EventBrite checkout before continuing"
                            );
                            return;
                        }
                        const result = await verifyOrder(orderId);
                        if (!result) return;
                        // Already settled from the saved picks, unless they
                        // have since changed them in the menus.
                        if (!showPicker && (result.registered || result.registration_problem)) return;
                        setClientError(null);
                    }

                    const ids = showPicker ? collectPickIds(formData, pickerSessions) : picksToIds(picks);
                    if (!ids) {
                        setClientError("Pick a workshop for each session.");
                        return;
                    }

                    register({ f_name : user?.user.first_name, l_name: user?.user.last_name, email: user?.user.email, ...ids } as registrationProps);
                }}
                // Paying registers people. The button is only for finishing by
                // hand when that didn't work, or when nothing was saved.
                hideSubmit={!isPaid && !orderId}
                isLoading={isPending || verifyPending}
                errorMessage={clientError || error?.message}
                errorCode={clientErrorCode || getErrorCode(error)}
            >
                <h1 className="text-center pb-4 border-b w-full">Register for FACT</h1>

                <FlowSteps current={2} />

                <div className="w-full max-w-md mx-auto flex flex-col gap-2 text-sm text-center">
                    <p>
                        <b>Registering signs you up for workshops.</b> You&apos;ll choose one workshop for each
                        session, and pick a Workshops Only or Workshops + Variety Show ticket.
                    </p>
                    <p>
                        <b>Only here for the Variety Show?</b> You don&apos;t need to register.{" "}
                        <Link href="/variety-show" className="underline hover:text-[var(--violet-800)]">
                            Get a Variety Show ticket here.
                        </Link>
                    </p>
                </div>

                {/* <div className="text-center">Workshop Selection</div> */}
                <Link
                    href="/workshops"
                    target="_blank"
                    className="underline hover:text-[var(--violet-800)]"
                >Browse Workshops</Link>

                {picksLoading || workshop3FullLoading ? (
                    <div className="w-fit mx-auto"><LoadingCircle /></div>
                ) : !showPicker ? (
                    <SavedPicksPanel
                        picks={picks}
                        onChange={() => setEditingPicks(true)}
                        hold={checkoutLocked ? "paid" : isHeld ? "held" : "ended"}
                        holdEndsAt={holdEndsAt}
                        onHoldAgain={() => savePicks(picksToIds(picks))}
                        isHolding={isSaving}
                        errorMessage={saveError?.message}
                    />
                ) : (
                    <>
                        {picks.filter((pick) => pick.problem).map((pick) => (
                            <p key={pick.session} role="alert" className="text-sm text-center text-red-600">
                                {pick.problem}. Pick another Session {pick.session} workshop.
                            </p>
                        ))}

                        <div className="flex self-start items-center gap-2">
                            <input
                                type="checkbox"
                                checked={isPerformer}
                                onChange={(e) => setIsPerformer(e.target.checked)}
                                id="performer"
                            />
                            <label htmlFor="performer">I am a Variety Show performer</label>
                        </div>

                        {isPerformer && <SearchableSelect
                            id="performer_id"
                            label="Select your Variety Show Act"
                            setState={setPerformerSession}
                            options={performerOptions}
                            placeholder=""
                        />}

                        {pickerSessions.map((session) =>
                            performerActSession === session - 1 && techTimes?.length ? (
                                <SearchableSelect
                                    key={`tech-${session}`}
                                    id={`workshop_${session}_id`}
                                    label={`Session ${session} (Performer)`}
                                    setState={setFormData}
                                    placeholder=""
                                    options={techTimes
                                        .filter((wks) => wks.session === session)
                                        .map((wks) => ({ value: wks.id.toString(), label: "Performer Tech Time" }))}
                                />
                            ) : (
                                <WorkshopSelect
                                    key={`workshop-${session}`}
                                    session={session}
                                    id={`workshop_${session}_id`}
                                    setState={setFormData}
                                    defaultValue={pickDefault(session)}
                                    ownHeldIds={isHeld ? picks.map((pick) => pick.workshop_id) : []}
                                />
                            )
                        )}
                        {!session3Open && (
                            <p className="text-sm">Session 3 workshops are full. Registration for Session 1 & 2 workshops is available at a discounted price.</p>
                        )}

                        <div className="static flex items-start gap-1">
                            <div>
                            <input
                                className="relative top-1"
                                required
                                type="checkbox"
                                id="terms-conditions"
                                checked={agreedToTerms}
                                onChange={(e) => setAgreedToTerms(e.target.checked)}
                            />
                            </div>
                            <span>
                                <p className="mb-2 lg:mb-4">
                                    By checking this box, I affirm that I agree to
                                    the following terms and conditions:{" "}
                                    <span className="text-red-600">*</span>
                                </p>
                                <div className="text-xs">
                                    <p>
                                        I. I am a registered student of a college or
                                        university with proof of ID or student
                                        enrollment.
                                    </p>
                                    <p>
                                        II. I am responsible for any self-inflicted
                                        loss, theft or damage of my person, personal
                                        valuables, or FACT Conference facilities,
                                        vendors, and furniture and therefore am
                                        liable for any missing belongings or costs
                                        incurred to repair any damage.
                                    </p>
                                    <p>
                                        III. I understand that there may be
                                        reactions to sensitive material discussed
                                        and that I am allowed to leave any space
                                        where I no longer feel comfortable in at any
                                        time.
                                    </p>
                                    <p>
                                        IV. I allow myself to be included in photos, videos, and livestreams taken by FACTographers during the event for promotional purposes. If I feel uncomfortable with this, I will promptly inform the FACTographer.

                                    </p>
                                    <p>
                                        V. I am responsible for all payments made
                                        for food, drink, parking, or Palengke
                                        purchases during the duration of the
                                        conference.
                                    </p>
                                    <p>
                                        VI. If I would like to rescind my registration, I must submit a request for a refund by October 11th.
                                    </p>
                                    <p>
                                        VII. PSA does not associate with contraband
                                        material such as alcohol, nicotine products,
                                        or other drug related items. Therefore, I
                                        will not bring any contraband material to
                                        any FACT-related event during the
                                        conference.
                                    </p>
                                    <p>
                                        VIII. I agree to follow all policies of the
                                        University of Illinois at Urbana-Champaign
                                        and its campus facilities that are outlined
                                        via their respective websites.
                                    </p>
                                    <p>
                                        IX. My data and information will be used
                                        solely for administering my participation in
                                        this event and acting as a source of contact
                                        for conference-related alerts and
                                        notifications. All payment information will
                                        be protected.
                                    </p>
                                    <p>
                                        X. PSA is committed to providing a safe, productive, and welcoming environment to all participants, including staff, vendors, guests, facilitators, and delegates. PSA has no tolerance for any form of discrimination, harassment, or bullying in any form at FACT-related events. Participants are expected to adhere to these principles and respect the rights of others.
                                    </p>
                                    <p className="ml-8">
                                        a. If you are a witness or are subject to
                                        unacceptable behavior, please report to any
                                        PSA, FACT, or trusted organization leader,
                                        who will assist in resolving the issue and
                                        escorting out any individuals disrupting the
                                        safe environment FACT aims to foster.
                                    </p>
                                    <p>
                                        XI. PSA FACT reserves the right to change,
                                        amend, add or remove any of the above Terms
                                        & Conditions in its sole discretion and
                                        without prior notice. If one or more of the
                                        conditions outlined in these Terms &
                                        Conditions should become invalid, the
                                        remaining conditions will continue to be
                                        valid and apply. These Terms & Conditions
                                        apply to all event participants (attendees,
                                        speakers, sponsors, exhibitors).
                                    </p>
                                </div>
                            </span>

                        </div>

                        {/* After paying, Register sends the menus' picks itself. */}
                        {!checkoutLocked && (
                            <div className="w-full flex flex-col items-center gap-2 text-center">
                                <button type="button" onClick={handleSavePicks} disabled={isSaving} className="pill pill--ink">
                                    {isSaving ? "Saving..." : "Save and hold my seats"}
                                </button>
                                {(pickError || saveError) && (
                                    <div role="alert" className="text-sm text-red-600">
                                        <p>{pickError || saveError?.message}</p>
                                        {!pickError && getErrorCode(saveError) && (
                                            <p className="text-xs">Error code: {getErrorCode(saveError)}</p>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                )}

                    {checkoutLocked && (
                        <div className="w-full max-w-md mx-auto flex flex-col items-center gap-2 text-center p-4 rounded-lg" style={{ border: "1px solid var(--hairline-on-light)" }}>
                            <p className="font-bold">
                                Payment Received{orderId ? `: Order #${orderId}` : ""}
                            </p>
                            {verifyPending ? (
                                <p className="text-sm text-[var(--ink-on-light-dim)]">Confirming your payment and registering you...</p>
                            ) : hasNoWorkshopsTicket ? (
                                <p className="text-sm text-red-600">{wrongTicketMessage(orderId)}</p>
                            ) : isPaid ? (
                                <p className="text-sm">Press the Register button below to finish your registration.</p>
                            ) : !orderId && orderIdUnknown ? (
                                <p className="text-sm">
                                    Don&apos;t purchase again. Contact FACT IT with the order number from your Eventbrite confirmation email.
                                </p>
                            ) : (
                                <p className="text-sm">
                                    Do not purchase again. Press Register below to finish. If it fails, contact FACT IT with your order number.
                                </p>
                            )}
                            <EmailHelpNote variant="ticket" />
                        </div>
                    )}
                    {!checkoutLocked && !checkoutReady && (
                        <div className="w-fit mx-auto"><LoadingCircle /></div>
                    )}
                    {!checkoutLocked && checkoutReady && showExistingOrders && (
                        <ExistingOrderPanel
                            email={userEmail}
                            orders={existingOrders}
                            onLink={handleLinkOrder}
                            pending={verifyPending}
                            errorMessage={linkError}
                            onShowCheckout={() => setShowCheckoutAnyway(true)}
                        />
                    )}
                    {!checkoutLocked && checkoutReady && !showExistingOrders && showPicker && (
                        <p className="text-sm text-center font-[550]">Save your workshops to open checkout.</p>
                    )}
                    {!checkoutLocked && checkoutReady && !showExistingOrders && checkoutOpened && <div className="w-full" style={canPay ? undefined : { display: "none" }}>
                    <div className="font-bold text-center">Checkout</div>
                    <br/>
                    <div className="text-center text-sm font-[550]">You&apos;ll be registered automatically once you pay. Stay on this page until you see your dashboard.</div>
                    <br/>
                    <TicketTypeChoice
                        isPerformer={isPerformer}
                        workshopsOnlySelected={ticketType}
                        onChange={setTicketType}
                    />
                    <br/>

                    {/*
                      UIUC discount code flow temporarily disabled — not a
                      removal. Re-enable by restoring this block; nothing else
                      on the backend or in useUiucPromoCode/useDelegateStatus
                      needs to change.
                    <div className="w-fit mx-auto max-w-md flex flex-col items-center gap-2 text-center p-4 rounded-lg" style={{ border: "1px solid var(--hairline-on-light)" }}>
                        {uiucError === "already_linked" && (
                            <p className="text-red-600 text-sm">
                                That UIUC NetID is already linked to a different FACT account.
                            </p>
                        )}

                        {!delegateStatus?.is_uiuc_verified ? (
                            <>
                                <p className="text-sm">UIUC student? Verify your NetID for a discount code.</p>
                                <a
                                    href={`${API_URL}/saml/login/`}
                                    className="pill pill--ink"
                                >
                                    Verify UIUC Status
                                </a>
                            </>
                        ) : delegateStatus.has_unredeemed_promo?.[currentTicketType] ? (
                            <>
                                <p className="text-sm">Your UIUC discount code for this ticket:</p>
                                <p className="text-lg font-bold">
                                    {delegateStatus.has_unredeemed_promo[currentTicketType]}
                                </p>
                                <p className="text-xs text-[var(--ink-on-light-dim)]">
                                    Enter this code in the Eventbrite checkout below.
                                </p>
                            </>
                        ) : promoCodeResult?.ticket_type === currentTicketType ? (
                            <>
                                <p className="text-sm">Your UIUC discount code for this ticket:</p>
                                <p className="text-lg font-bold">{promoCodeResult.code}</p>
                                <p className="text-xs text-slate-600">
                                    Enter this code in the Eventbrite checkout below.
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="text-sm">
                                    For UIUC Students: Verify your status and get your discount code!
                                </p>
                                <button
                                    type="button"
                                    onClick={() => getPromoCode(currentTicketType)}
                                    className="pill pill--ink"
                                    disabled={promoCodePending}
                                >
                                    {promoCodePending ? "Getting code..." : "Get My Discount Code"}
                                </button>
                                {promoCodeError && (
                                    <p className="text-red-600 text-xs">{promoCodeError.message}</p>
                                )}
                            </>
                        )}
                    </div>
                    */}
                    <UiucCodeInstructions variant={isPerformer ? "performer" : "standard"} />
                    <div className="w-fit mx-auto flex items-center pt-2"></div>
                    <br/>
                    <div className="mx-auto w-full">
                        <EventbriteCheckout eventId={WORKSHOP_EVENT_ID} hidden={!workshopsOnly} onOrderComplete={handleOrderComplete} />
                        <EventbriteCheckout eventId={BUNDLE_EVENT_ID} promoCode={BUNDLE_PROMO_CODE} hidden={workshopsOnly} onOrderComplete={handleOrderComplete} />
                    </div>
                    <DifferentEmailOrderLink onLink={handleLinkOrder} pending={verifyPending} errorMessage={linkError} />
                    </div>
                }
            </FormContainer>

        </RegPageContainer>
    );
}
