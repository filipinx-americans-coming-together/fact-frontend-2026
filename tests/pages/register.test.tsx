import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { renderWithQueryClient } from '../testUtils';

vi.mock('../../src/util/constants', async (original) => ({
  ...(await original<object>()),
  API_URL: 'http://api.test',
}));
const push = vi.fn();
const router = { push };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/my-fact/register',
}));
vi.mock('../../src/components/formatting/RegPageContainer', () => ({ default: ({ children }: any) => <div>{children}</div> }));

// Stands in for Eventbrite's iframe and counts mounts, because remounting it
// is what used to show people a second checkout.
const checkout = vi.hoisted(() => ({ mounts: 0, complete: null as null | ((o: any) => void) }));
vi.mock('../../src/components/ui/EventbriteCheckout', async () => {
  const { useEffect } = await import('react');
  return {
    default: ({ hidden, onOrderComplete }: any) => {
      useEffect(() => { checkout.mounts++; }, []);
      if (!hidden) checkout.complete = onOrderComplete;
      return <div data-testid={hidden ? 'checkout-hidden' : 'checkout'} />;
    },
  };
});

import Register from '../../src/app/my-fact/register/page';

const WORKSHOPS = [
  { pk: 11, session: 1, title: 'Alpha' }, { pk: 12, session: 1, title: 'Beta' }, { pk: 19, session: 1, title: 'tech-time' },
  { pk: 21, session: 2, title: 'Gamma' }, { pk: 31, session: 3, title: 'Delta' },
];
const pick = (id: number, problem: string | null = null) => {
  const w = WORKSHOPS.find((x) => x.pk === id)!;
  return { session: w.session, workshop_id: id, title: w.title, problem };
};

let server: { picks: any[]; hold: number; paid: boolean; registered: boolean; verifyError: boolean; fillsUp: number | null; session3Full: boolean; putError: null | { status: number; message: string } };
let requests: { method: string; path: string; body: any }[];

function fakeFetch(url: string, init: any = {}) {
  const path = url.replace('http://api.test', '');
  const method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(init.body) : undefined;
  if (method !== 'GET') requests.push({ method, path, body });
  const json = (data: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'X-CSRFToken': 't' } }));
  const me = {
    user: [{ pk: 1, fields: { first_name: 'A', last_name: 'B', email: 'a@a.com' } }],
    delegate: [{ pk: 1, fields: {} }], registration: [],
  };

  if (path === '/csrf/') return json({});
  if (path === '/registration/delegates/me/')
    return json({ ...me, registration: server.registered ? [{ fields: { delegate: 1, workshop: 11 } }] : [] });
  if (path === '/registration/delegates/me/picks/') {
    if (method === 'PUT') {
      if (server.putError) return json({ message: server.putError.message }, server.putError.status);
      server.hold = 900;
      server.picks = Object.values(body).map((id) => pick(Number(id)));
    }
    return json({ picks: server.picks, hold_seconds_left: server.hold });
  }
  if (path === '/registration/delegates/') return json(me);
  if (path === '/registration/delegate-status/')
    return json({ is_authenticated: true, payment_status: server.paid ? 'paid' : 'unpaid', ticket_type: server.paid ? 'bundle' : null });
  if (path === '/registration/find-my-order/') return json({ already_paid: false, orders: [] });
  if (path === '/registration/verify-payment/') {
    if (server.verifyError) return json({ message: 'Could not verify order with Eventbrite' }, 503);
    server.paid = true;
    server.picks = server.picks.map((p) => (p.workshop_id === server.fillsUp ? pick(p.workshop_id, `${p.title} is full`) : p));
    const problem = server.picks.find((p) => p.problem)?.problem ?? null;
    server.registered = server.picks.length > 0 && !problem;
    return json({ payment_status: 'paid', ticket_type: 'bundle', registered: server.registered, registration_problem: problem });
  }
  if (path === '/fact-admin/flags/workshop-3-full/') return json([{ fields: { label: 'workshop-3-full', value: server.session3Full } }]);
  if (path.startsWith('/fact-admin/flags/')) return json([{ fields: { label: 'x', value: true } }]);
  if (path === '/registration/workshops/')
    return json(WORKSHOPS.map((w) => ({ pk: w.pk, fields: { title: w.title, session: w.session, location: w.pk } })));
  if (path.startsWith('/registration/workshops/')) return json({ registrations: 0 });
  if (path === '/registration/locations/') return json(WORKSHOPS.map((w) => ({ pk: w.pk, fields: { capacity: 10, session: w.session } })));
  throw new Error(`Unexpected ${method} ${path}`);
}

async function choose(session: number, title: string) {
  const label = await screen.findByText(new RegExp(`^Session ${session}`));
  const field = label.parentElement as HTMLElement;
  fireEvent.click(field.querySelector('input:not([type=radio]), button') as HTMLElement);
  fireEvent.click(await screen.findByText(new RegExp(title)));
}
const agree = () => {
  const box = document.getElementById('terms-conditions') as HTMLInputElement;
  if (!box.checked) fireEvent.click(box);
};
const saveOnly = () => fireEvent.click(screen.getByRole('button', { name: 'Save and hold my seats' }));
const save = () => { agree(); saveOnly(); };
const verifies = () => requests.filter((r) => r.path === '/registration/verify-payment/');
const pay = () => act(async () => checkout.complete!({ orderId: '555' }));
const submit = () => fireEvent.submit(document.querySelector('form')!);
const puts = () => requests.filter((r) => r.method === 'PUT');
const registrations = () => requests.filter((r) => r.path === '/registration/delegates/');

describe('Register: saving workshops before payment', () => {
  beforeEach(() => {
    server = { picks: [], hold: 900, paid: false, registered: false, verifyError: false, fillsUp: null, session3Full: false, putError: null };
    requests = [];
    checkout.mounts = 0;
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(fakeFetch));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); push.mockClear(); });

  it('opens checkout only after all sessions are saved', async () => {
    renderWithQueryClient(<Register />);
    await choose(1, 'Alpha');
    expect(await screen.findByText('Save your workshops to open checkout.')).toBeInTheDocument();
    expect(checkout.mounts).toBe(0);

    save();
    expect(await screen.findByText('Pick a workshop for each session.')).toBeInTheDocument();
    expect(puts()).toHaveLength(0);

    await choose(2, 'Gamma');
    await choose(3, 'Delta');
    save();
    expect(await screen.findByText('Your seats are held')).toBeInTheDocument();
    expect(puts()[0].body).toEqual({ workshop_1_id: '11', workshop_2_id: '21', workshop_3_id: '31' });
    expect(screen.getByTestId('checkout')).toBeVisible();
  });

  it('keeps checkout closed when saving fails', async () => {
    server.putError = { status: 409, message: 'Alpha is full' };
    renderWithQueryClient(<Register />);
    await choose(1, 'Alpha'); await choose(2, 'Gamma'); await choose(3, 'Delta');
    save();
    expect(await screen.findByText('Alpha is full')).toBeInTheDocument();
    expect(checkout.mounts).toBe(0);
  });

  it('needs the terms accepted before saving, so before paying', async () => {
    renderWithQueryClient(<Register />);
    await choose(1, 'Alpha'); await choose(2, 'Gamma'); await choose(3, 'Delta');
    saveOnly();
    expect(await screen.findByText('Agree to the terms and conditions.')).toBeInTheDocument();
    expect(puts()).toHaveLength(0);
  });

  it('registers restored picks on payment, with no Register button to press', async () => {
    server.picks = [pick(11), pick(21), pick(31)];
    renderWithQueryClient(<Register />);
    expect(await screen.findByText('Your seats are held')).toBeInTheDocument();
    await screen.findByTestId('checkout');
    expect(screen.queryByRole('button', { name: 'Register' })).toBeNull();

    await pay();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/my-fact/dashboard'));
    expect(verifies()).toHaveLength(1);
    expect(registrations()).toHaveLength(0);
    expect(localStorage.length).toBe(0);
  });

  it('lets someone finish by hand when a workshop fills up while they pay', async () => {
    server.picks = [pick(11), pick(21), pick(31)];
    server.fillsUp = 11;
    renderWithQueryClient(<Register />);
    await screen.findByTestId('checkout');
    await pay();

    expect(await screen.findByText('Alpha is full. Pick another Session 1 workshop.')).toBeInTheDocument();
    expect(screen.getByText(/We have received your payment! Don't purchase again\. Alpha is full\./)).toBeInTheDocument();
    expect(screen.queryByTestId('checkout')).toBeNull();
    expect(push).not.toHaveBeenCalled();

    await choose(1, 'Beta');
    submit();
    await waitFor(() => expect(registrations()).toHaveLength(1));
    expect(registrations()[0].body).toMatchObject({ workshop_1_id: '12', workshop_2_id: '21', workshop_3_id: '31' });
  });

  it('retries an unconfirmed order once on the next visit', async () => {
    localStorage.setItem('fact-eventbrite-order:a@a.com', '555');
    server.picks = [pick(11), pick(21), pick(31)];
    server.verifyError = true;
    const { unmount } = renderWithQueryClient(<Register />);
    expect(await screen.findByText(/Could not verify order with Eventbrite/)).toBeInTheDocument();
    expect(verifies()).toHaveLength(1);
    expect(checkout.mounts).toBe(0);
    unmount();

    server.verifyError = false;
    renderWithQueryClient(<Register />);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/my-fact/dashboard'));
    expect(verifies()).toHaveLength(2);
  });

  it('hides, but never remounts, checkout while changing workshops', async () => {
    server.picks = [pick(11), pick(21), pick(31)];
    renderWithQueryClient(<Register />);
    await screen.findByTestId('checkout');
    const mounts = checkout.mounts;

    fireEvent.click(screen.getByRole('button', { name: 'Change workshops' }));
    await choose(1, 'Beta');
    expect(screen.getByTestId('checkout')).not.toBeVisible();
    save();
    await screen.findByText('Your seats are held');
    expect(screen.getByTestId('checkout')).toBeVisible();
    expect(puts()[0].body).toEqual({ workshop_1_id: '12', workshop_2_id: '21', workshop_3_id: '31' });
    expect(checkout.mounts).toBe(mounts);
  });

  it('asks for a new pick, before payment, when a saved one filled up', async () => {
    server.picks = [pick(11, 'Alpha is full'), pick(21), pick(31)];
    renderWithQueryClient(<Register />);
    expect(await screen.findByText('Alpha is full. Pick another Session 1 workshop.')).toBeInTheDocument();
    expect(checkout.mounts).toBe(0);
    await choose(1, 'Beta');
    save();
    await screen.findByText('Your seats are held');
    expect(puts()[0].body).toEqual({ workshop_1_id: '12', workshop_2_id: '21', workshop_3_id: '31' });
  });

  it('needs only Sessions 1 and 2 when Session 3 is full', async () => {
    server.session3Full = true;
    renderWithQueryClient(<Register />);
    expect(await screen.findByText(/Session 3 workshops are full/)).toBeInTheDocument();
    await choose(1, 'Alpha'); await choose(2, 'Gamma');
    save();
    await screen.findByText('Your seats are held');
    expect(puts()[0].body).toEqual({ workshop_1_id: '11', workshop_2_id: '21' });
  });

  it('lets someone who paid without saved picks choose and register directly', async () => {
    server.paid = true;
    renderWithQueryClient(<Register />);
    await screen.findByText(/Payment Received/);
    expect(screen.queryByRole('button', { name: 'Save and hold my seats' })).toBeNull();
    await choose(1, 'Alpha'); await choose(2, 'Gamma'); await choose(3, 'Delta');
    submit();
    await waitFor(() => expect(registrations()).toHaveLength(1));
    expect(registrations()[0].body).toMatchObject({ workshop_1_id: '11', workshop_2_id: '21', workshop_3_id: '31' });
  });

  it('remembers a performer after a reload, so they get the right ticket', async () => {
    server.picks = [pick(19), pick(21), pick(31)];
    renderWithQueryClient(<Register />);
    expect(await screen.findByText('Performer Tech Time')).toBeInTheDocument();
    expect(await screen.findByText(/Performers don't need a Variety Show ticket/)).toBeInTheDocument();
  });

  it('saves tech time for a performer, once they name their act', async () => {
    renderWithQueryClient(<Register />);
    fireEvent.click(await screen.findByLabelText('I am a Variety Show performer'));
    await choose(1, 'Alpha'); await choose(2, 'Gamma'); await choose(3, 'Delta');
    save();
    expect(await screen.findByText('Select your Variety Show act.')).toBeInTheDocument();
    const act_ = (await screen.findByText(/Select your Variety Show Act/)).parentElement as HTMLElement;
    fireEvent.click(act_.querySelector('input') as HTMLElement);
    fireEvent.click(await screen.findByText('Purple Cakes'));
    await choose(1, 'Performer Tech Time');
    save();
    await screen.findByText('Your seats are held');
    expect(puts()[0].body.workshop_1_id).toBe('19');
  });

  it('closes checkout when the hold ends, and reopens the same one when held again', async () => {
    server.picks = [pick(11), pick(21), pick(31)];
    server.hold = 1;
    renderWithQueryClient(<Register />);
    await screen.findByTestId('checkout');
    const mounts = checkout.mounts;
    expect(screen.getByRole('button', { name: 'I need more time' })).toBeInTheDocument();

    expect(await screen.findByText('Your seats are no longer held', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('checkout')).not.toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Hold my seats again' }));
    expect(await screen.findByText('Your seats are held')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent(/^1[45]:\d\d$/);
    expect(screen.queryByRole('button', { name: 'I need more time' })).toBeNull();
    expect(screen.getByTestId('checkout')).toBeVisible();
    expect(checkout.mounts).toBe(mounts);
    expect(puts()[0].body).toEqual({ workshop_1_id: 11, workshop_2_id: 21, workshop_3_id: 31 });
  });

  it('asks for the hold again on a later visit instead of opening checkout', async () => {
    server.picks = [pick(11), pick(21), pick(31)];
    server.hold = 0;
    renderWithQueryClient(<Register />);
    expect(await screen.findByText('Your seats are no longer held')).toBeInTheDocument();
    expect(checkout.mounts).toBe(0);
  });

  it('asks for a new workshop when the seat was taken after the hold ended', async () => {
    server.picks = [pick(11), pick(21), pick(31)];
    server.hold = 0;
    renderWithQueryClient(<Register />);
    const again = await screen.findByRole('button', { name: 'Hold my seats again' });
    server.putError = { status: 409, message: 'Alpha is full' };
    server.picks = [pick(11, 'Alpha is full'), pick(21), pick(31)];
    fireEvent.click(again);
    expect(await screen.findByText('Alpha is full. Pick another Session 1 workshop.')).toBeInTheDocument();
    expect(checkout.mounts).toBe(0);
  });

  it('shows no timer once someone has paid', async () => {
    server.picks = [pick(11), pick(21), pick(31)];
    server.paid = true;
    renderWithQueryClient(<Register />);
    expect(await screen.findByText('Your workshops are saved')).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.getByRole('button', { name: 'Register' })).toBeInTheDocument();
  });
});
