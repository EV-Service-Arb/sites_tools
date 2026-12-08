import { afterEach, describe, expect, it, vi } from "vitest";
import { leadRef, type Slots } from "../src/index";
import { quoteRoute } from "../src/next/index";
import { createBookingSource, leadWebhook, openSqliteLeadStore, type BookingSource, type PayLink, type WebhookOutbox } from "../src/server/index";
import { fixtureSite } from "./support/fixtures";

const site = fixtureSite("aquafix");
const NOW = 1_800_000_000_000;
const START = "2026-12-09T09:00:00Z";
const LATER = "2026-12-09T10:00:00Z";
const sid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const post = (fields: Record<string, string>, json = true) => {
  const body = new URLSearchParams({ location: "royat", locale: "fr", form_id: "quote", t: String(NOW - 10_000), website: "", job: "blocked_drain", zip: "63130", mobile: "0612345678", ...fields });
  const headers: Record<string, string> = { host: "royat.aquafix.top", "content-type": "application/x-www-form-urlencoded" };
  if (json) headers["accept"] = "application/json";
  return new Request("https://aquafix.top/quote", { method: "POST", body, headers });
};

const opened: WebhookOutbox[] = [];
afterEach(() => {
  for (const o of opened.splice(0)) o.close();
  vi.unstubAllEnvs();
});

type Event = { id: string; type: string; properties: Record<string, unknown> };
/** The conductor's ingest: a verdict per event, by its type, from `verdict`; `status` for the whole answer. */
function ingest(verdict: (e: Event) => { status: string; reason?: string }, status = 207) {
  const batches: Event[][] = [];
  const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const events = (JSON.parse(String(init?.body)) as { events: Event[] }).events;
    batches.push(events);
    if (status !== 207) return new Response(null, { status });
    return Response.json({ results: events.map((e, index) => ({ index, id: e.id, ...verdict(e) })) }, { status: 207 });
  });
  return { fetch, batches };
}

const PREPAY = { time_zone: "Europe/Paris", duration_minutes: 60, prepay: { amount_cents: 3000, currency: "EUR" }, days: [] };

function harness(panel: ReturnType<typeof ingest>, pay: PayLink = { kind: "not_held" }, slots: Slots | null = PREPAY) {
  const store = openSqliteLeadStore(":memory:");
  const hook = leadWebhook(site, { leadsDb: { kind: "sqlite", path: ":memory:" }, leadWebhook: { url: "http://panel.local/ingest", keyId: "k", secret: "s" } }, {
    needLabel: subject => subject,
    fetch: panel.fetch as unknown as typeof fetch,
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  });
  if (!hook) throw new Error("expected the webhook on");
  opened.push(hook.outbox);
  const booking: BookingSource = { slots: async () => slots, payLink: vi.fn(async () => pay) };
  const route = quoteRoute(site, {
    env: () => ({ leadsDb: { kind: "sqlite", path: ":memory:" }, posthogKey: null, posthogHost: "https://eu.i.posthog.com", trustedProxy: null }),
    notifier: () => ({ notify: async () => undefined }),
    webhook: () => hook,
    booking,
    unavailable: () => ({ title: "", heading: "", body: "", callLabel: "" }),
    store: () => store,
    defer: () => undefined,
    now: () => NOW,
    log: { warn: vi.fn(), error: vi.fn() },
  });
  return { route, hook, store, booking };
}

const accepted = () => ({ status: "accepted" });

describe("a native start posted with the lead", () => {
  it("is sent with its lead.created in one batch as the visitor waits, and booked on the panel's word", async () => {
    const panel = ingest(accepted);
    const { route, hook } = harness(panel);
    const res = await route(post({ start_at: START, submission_id: sid(1) }));
    expect(await res.json()).toEqual({ ok: true, location: `/fr/thanks?booked=${encodeURIComponent(START)}`, lead: leadRef(1, sid(1)), booking: { status: "booked", start_at: START } });
    expect(panel.batches.map(b => b.map(e => e.type))).toEqual([["lead.created", "booking.requested"]]);
    expect(panel.batches[0]?.[1]?.properties).toEqual({ lead_ref: leadRef(1, sid(1)), provider: "native", start_at: START });
    expect(hook.outbox.rows().map(r => r.state)).toEqual(["delivered", "delivered"]);
  });

  it("held for a deposit: the script is given the pay link, a plain post is sent to it", async () => {
    const url = "https://sites.example/api/hooks/booking/native/pay/tok";
    const { route } = harness(ingest(accepted), { kind: "held", url });
    expect(await (await route(post({ start_at: START, submission_id: sid(2) }))).json()).toMatchObject({ booking: { status: "held", start_at: START, pay: url } });
    const plain = await route(post({ start_at: START }, false));
    expect(plain.status).toBe(303);
    expect(plain.headers.get("location")).toBe(url);
  });

  it("taken: refused at start_at with the lead kept, and another start of the same submission books that lead", async () => {
    const panel = ingest(e => (e.type === "booking.requested" && e.properties["start_at"] === START ? { status: "rejected", reason: "slot_taken: no worker is free then" } : accepted()));
    const { route, store } = harness(panel);
    const taken = await route(post({ start_at: START, submission_id: sid(3) }));
    expect(taken.status).toBe(422);
    expect(await taken.json()).toEqual({ ok: false, field: "start_at", reason: "slot_taken" });
    const again = await route(post({ start_at: LATER, submission_id: sid(3) }));
    expect(await again.json()).toMatchObject({ lead: leadRef(1, sid(3)), booking: { status: "booked", start_at: LATER } });
    expect((await store.findSubmission(sid(3)))?.id).toBe(1);
    const plain = await route(post({ start_at: START }, false));
    expect(plain.status).toBe(303);
    expect(plain.headers.get("location")).toMatch(/\?lead_error=start_at&.*#quote$/);
  });

  it("without the panel's word is pending, its rows left to the outbox's timer", async () => {
    const { route, hook } = harness(ingest(accepted, 503));
    expect(await (await route(post({ start_at: START, submission_id: sid(4) }))).json()).toMatchObject({ booking: { status: "pending", start_at: START } });
    expect(hook.outbox.rows().map(r => r.state)).toEqual(["pending", "pending"]);
  });

  it("is never booked when its pay link cannot be read: pending", async () => {
    const { route } = harness(ingest(accepted), { kind: "down", detail: "answered 404 without JSON" });
    expect(await (await route(post({ start_at: START, submission_id: sid(5) }))).json()).toMatchObject({ booking: { status: "pending" } });
  });

  it("under a calendar with no deposit is booked without asking for a pay link", async () => {
    const { route, booking } = harness(ingest(accepted), { kind: "down", detail: "never asked" }, { ...PREPAY, prepay: null });
    expect(await (await route(post({ start_at: START, submission_id: sid(7) }))).json()).toMatchObject({ booking: { status: "booked" } });
    expect(booking.payLink).not.toHaveBeenCalled();
  });

  it("not an instant: refused before any lead is stored", async () => {
    const panel = ingest(accepted);
    const { route, store } = harness(panel);
    expect(await (await route(post({ start_at: "tomorrow 9h", submission_id: sid(6) }))).json()).toEqual({ ok: false, field: "start_at" });
    expect(await store.findSubmission(sid(6))).toBeNull();
    expect(panel.batches).toEqual([]);
  });
});

describe("createBookingSource", () => {
  const SLOTS = { time_zone: "Europe/Paris", duration_minutes: 60, prepay: null, days: [{ date: "2026-12-09", starts: ["09:00", "10:00"] }] };
  const source = (answer: () => Response) => {
    vi.stubEnv("SITES_PANEL_INTERNAL_URL", "http://sites.svc/api/internal");
    const fetch = vi.fn(async (_url: string | URL | Request) => answer());
    return { fetch, source: createBookingSource(site, { fetch: fetch as unknown as typeof globalThis.fetch, now: () => NOW, log: { error: vi.fn() } }) };
  };

  it("reads the contract's slots, and offers none for {} or a source down", async () => {
    const { fetch, source: live } = source(() => Response.json(SLOTS));
    expect(await live.slots("royat")).toEqual(SLOTS);
    expect(String(fetch.mock.calls[0]?.[0])).toBe("http://sites.svc/api/internal/brands/aquafix/locations/royat/slots?from=2027-01-15&days=14");
    expect(await source(() => Response.json({})).source.slots("royat")).toBeNull();
    expect(await source(() => new Response("", { status: 502 })).source.slots("royat")).toBeNull();
    expect(await live.slots("nowhere")).toBeNull();
  });

  it("a pay link: held with its URL, not_held on the panel's own 404, down on anything else", async () => {
    expect(await source(() => Response.json({ url: "https://sites.example/pay/t" })).source.payLink("lead-1-0000abcd")).toEqual({ kind: "held", url: "https://sites.example/pay/t" });
    expect(await source(() => Response.json({ error: "not_held" }, { status: 404 })).source.payLink("lead-1-0000abcd")).toEqual({ kind: "not_held" });
    expect((await source(() => new Response("nope", { status: 404 })).source.payLink("lead-1-0000abcd")).kind).toBe("down");
  });
});
