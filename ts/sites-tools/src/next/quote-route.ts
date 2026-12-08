import { after } from "next/server.js";
import { CONFIRM_PATH, confirmQuery } from "./confirm-route";
import { createAcceptLead, PRICE_CHANGED, submitTagsOf } from "../core/accept";
import { analyticsSink, EVENTS } from "../core/analytics";
import { RateLimiter } from "../core/antispam";
import { CARD_FIELD, CARD_ID, channelOf, LEAD_CARD_PARAM, LEAD_ERROR_PARAM, type LeadStore } from "../core/lead";
import { bookingRejection, type SiteChannel } from "@evinvest/sites-contract";
import { BOOKED_PARAM, postedStart, START_AT_FIELD } from "../core/booking/model";
import type { BookingSource } from "../server/booking-source";
import type { Place } from "../core/place/types";
import { createPlaceView } from "../core/place/view";
import { createRouting } from "../core/routing";
import { bakedPlace, contactOf, type Site } from "../core/site";
import { thanksSuffix } from "../core/status";
import { clientKey, type ProxyTrust } from "../server/client-key";
import type { ServerEnv } from "../server/env";
import { openLeadStore } from "../server/lead-store";
import type { LeadWebhook } from "../server/lead-webhook";
import type { LeadNotifier } from "../server/notify";
import type { PricingSource } from "../server/pricing-source";

/**
 * `app/quote/route.ts` — the no-JS path, and the one that has to keep working:
 * a plain form POST answered with a 303, so a refresh does not resubmit.
 * A refused lead goes back to its card with the field to fix
 * (`/fr?lead_error=phone#devis`); a script asking for JSON (`Accept:
 * application/json`) is answered `422 { ok: false, field }` instead, and
 * `200 { ok: true, location, lead, cents?, slot?, booking? }` for a lead taken — `lead`
 * its public reference (`leadRef`), `cents` the price the server took it at,
 * `slot` the preferred slot it kept (`{ date?, part? }`).
 *
 * A lead posted with a `native` start (`start_at`) waits for the panel: its
 * `lead.created` and `booking.requested` go out at once, in one batch, and the
 * verdict is the answer — `booking: { status, start_at, pay? }`: `booked`;
 * `held` until the deposit is paid at `pay` (a plain post is sent there);
 * `pending` when the panel's word did not come (the outbox sends it on, and
 * the business calls). A start the panel refused (`slot_taken`,
 * `slot_off_grid`, `slot_out_of_range`) is a refusal of `start_at`, the
 * lead kept: `422 { ok: false, field: "start_at", reason }`, or the 303 back.
 *
 * ```ts
 * export const dynamic = "force-dynamic";
 * export const POST = quoteRoute(site, { env: serverEnv, notifier, webhook, unavailable, anchor: "devis" });
 * ```
 */
export interface UnavailableCopy {
  title: string;
  heading: string;
  body: string;
  callLabel: string;
}

export interface QuoteRouteDeps<L extends string> {
  /** `production` and `leadRateLimit` may be left out (a test's env): production's limit, no development warnings. */
  env: () => Pick<ServerEnv, "leadsDb" | "posthogKey" | "posthogHost" | "trustedProxy"> & Partial<Pick<ServerEnv, "production" | "leadRateLimit">>;
  /** Built once (and at boot, by the brand) so a missing sender fails startup, not a lead. */
  notifier: () => LeadNotifier;
  /**
   * The signed lead webhook, or `null` when it is off (`leadWebhook`). A lead
   * is queued before the 303 and sent after it; the brand's
   * `instrumentation.ts` should `start()` it so a restart resumes the queue
   * without waiting for the next lead.
   */
  webhook?: () => LeadWebhook | null;
  /** The self-contained 500's words, when the store refused the lead. */
  unavailable: (locale: L, place: Place<L> | null) => UnavailableCopy;
  /**
   * The price list an `estimate` or `fixed` lead is priced from — the same
   * source the page showed (`createPricingSource`); absent → `site.pricing`.
   */
  pricing?: PricingSource;
  /** The panel's reads for a `native` booking: the pay link of a held one. */
  booking?: BookingSource;
  /** Opened on first use (`next build` imports the route); defaults to `LEADS_DB_URL`'s. */
  store?: () => LeadStore;
  /** Defaults to `env().leadRateLimit`, built on the first lead. */
  limiter?: RateLimiter;
  /**
   * The card's id a refused lead is sent back to, when the form did not post
   * its own (`card`, which `LeadCapture` does): `quote` by default, the
   * `LeadCapture` default. A slug, `[a-z0-9-]`; a callback lands on
   * `<anchor>-callback`.
   */
  anchor?: string;
  /**
   * The brand's QA cookie (`AnalyticsBoundary`'s and `AbSwitcher`'s
   * `qaCookie`). A post carrying it with a value is a test visit: its
   * `lead_form_submit` and `lead_form_reject` say `forced: true`, as the
   * browser's events of the same visit do. Absent → no `forced` key.
   */
  qaCookie?: string;
  /** Work after the response; `after` from `next/server` by default. */
  defer?: (task: () => Promise<void> | void) => void;
  now?: () => number;
  log?: Pick<Console, "warn" | "error">;
}

/** The Rust server's body limit; a quote is a few short fields. */
const MAX_BODY = 64 * 1024;

/** Outside production, with no `TRUSTED_PROXY`: the one hop a dev server has. */
const DEV_TRUST: ProxyTrust = { xffHops: 1 };

class TooLarge extends Error {}

/**
 * The form, read with a hard cut-off: `Content-Length` is only the client's
 * word, and a chunked body has none, so the bytes are counted as they arrive.
 */
async function readForm(request: Request): Promise<FormData> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) throw new TooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel();
        throw new TooLarge();
      }
      chunks.push(value);
    }
  }
  const body = new Uint8Array(new ArrayBuffer(size));
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return new Response(body, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
}

const escape = (s: string): string =>
  s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location } });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/** `LeadCapture`'s own post asks for JSON; a plain form post never does. */
const wantsJson = (request: Request): boolean => (request.headers.get("accept") ?? "").includes("application/json");

export function quoteRoute<L extends string, P extends string>(
  site: Site<L, P>,
  deps: QuoteRouteDeps<L>,
): (request: Request) => Promise<Response> {
  const anchor = deps.anchor ?? "quote";
  if (!CARD_ID.test(anchor)) throw new Error(`quoteRoute: the anchor must be a slug ([a-z0-9-]), got ${JSON.stringify(anchor)}`);
  const accept = createAcceptLead(site);
  const routing = createRouting(site);
  let limiter = deps.limiter;
  const defer = deps.defer ?? after;
  const log = deps.log ?? console;
  let store: LeadStore | undefined;
  let notifier: LeadNotifier | undefined;
  let webhook: LeadWebhook | null | undefined;
  const leadWebhook = (): LeadWebhook | null => {
    if (webhook === undefined) {
      webhook = deps.webhook?.() ?? null;
      // Idempotent: a brand that started it at boot keeps its timer.
      webhook?.start();
    }
    return webhook;
  };
  // Read before the lead is stored, so a webhook that cannot be built must
  // not throw here: it would cost the lead. `enqueue` says why, after the insert.
  const webhookOn = (): boolean => {
    try {
      return leadWebhook() !== null;
    } catch {
      // `enqueue` says why, once the lead is stored.
      return false;
    }
  };
  const leadStore = (): LeadStore => {
    store ??= deps.store ? deps.store() : openLeadStore(deps.env().leadsDb);
    return store;
  };

  /** Where a page of the submitting place is — or of the brand, with none. */
  function href(request: Request, slug: string | null, locale: L, suffix: string): string {
    const place = slug ? bakedPlace(site, slug) : undefined;
    if (!place) return `/${locale}${suffix}`;
    // Links follow the host the form was posted from: the place's own, or the
    // apex fallback path.
    const mode = routing.hostSlug(request.headers.get("host") ?? "") === place.slug ? "host" : "path";
    return createPlaceView(site, place, locale, mode).href(suffix);
  }

  /**
   * Back to the card, with the field to fix and the need already chosen —
   * slugs only: a phone or a name in a URL ends up in logs and analytics. The
   * card is the one the form posted, if its id is a slug.
   */
  function refused(form: FormData, field: string, channel: SiteChannel): string {
    const query = new URLSearchParams({ [LEAD_ERROR_PARAM]: field });
    const subject = form.get(site.lead.wire.subject);
    if (channel === "form" && typeof subject === "string" && site.lead.subjects.includes(subject as P)) query.set("need", subject);
    const posted = form.get(CARD_FIELD);
    const card = typeof posted === "string" && CARD_ID.test(posted) ? posted : anchor;
    const target = `${card}${channel === "callback" ? "-callback" : ""}`;
    // The fragment never reaches the server: the query names the card too.
    query.set(LEAD_CARD_PARAM, target);
    return `?${query}#${target}`;
  }

  /**
   * A native start for a stored lead, given its worker by the panel as the visitor waits. Never
   * refuses but on the panel's word about the start: anything else the panel did not say is
   * `pending`, the lead stored and its request left to the outbox.
   */
  async function bookNative(id: number, slug: string | null, leadRef: string, startAt: string): Promise<{ status: "booked" } | { status: "held"; pay: string } | { status: "pending" } | { status: "refused"; reason: string }> {
    const hook = leadWebhook();
    if (!hook) {
      log.warn(`quote: lead ${id} posted a native start, but the lead webhook is off; answered pending`);
      return { status: "pending" };
    }
    const sent = await hook.bookNative({ lead_ref: leadRef, provider: "native", start_at: startAt });
    if (sent.kind !== "verdict") {
      log.warn(`quote: lead ${id}'s native start: ${sent.kind === "unsent" ? "no verdict from the panel, left to the outbox" : "its lead was never queued"}; answered pending`);
      return { status: "pending" };
    }
    const { status, reason } = sent.verdict;
    if (status === "accepted" || status === "duplicate") {
      // The panel holds a slot only under a calendar's deposit: none, nothing to ask.
      if (slug !== null && (await deps.booking?.slots(slug))?.prepay === null) return { status: "booked" };
      const pay = deps.booking ? await deps.booking.payLink(leadRef) : ({ kind: "down", detail: "no booking source" } as const);
      if (pay.kind === "held") return { status: "held", pay: pay.url };
      if (pay.kind === "not_held") return { status: "booked" };
      // The slot is the lead's, maybe held: the visitor is promised the call, never a booking unconfirmed.
      log.error(`quote: lead ${id}'s native start was given, but its pay link could not be read (${pay.detail}); answered pending`);
      return { status: "pending" };
    }
    const word = status === "rejected" ? bookingRejection(reason ?? "") : null;
    if (word === "slot_taken" || word === "slot_off_grid" || word === "slot_out_of_range") return { status: "refused", reason: word };
    log.warn(`quote: lead ${id}'s native start was ${status} (${word ?? "no booking word"}); answered pending`);
    return { status: "pending" };
  }

  /** Self-contained: the thing that failed may be the thing that renders pages. */
  function unavailable(slug: string | null, locale: L): Response {
    const place = (slug ? bakedPlace(site, slug) : undefined) ?? null;
    const phone = place ? contactOf(site, place).phone : site.brand.phone;
    const words = deps.unavailable(locale, place);
    const call = phone ? `<p><a href="tel:${escape(phone.replace(/[^\d+]/g, ""))}">${escape(words.callLabel)}</a></p>` : "";
    const html = `<!doctype html><html lang="${escape(locale)}"><meta charset="utf-8"><meta name="robots" content="noindex"><title>${escape(words.title)}</title><body style="font-family:system-ui;max-width:36rem;margin:4rem auto;padding:0 1.25rem"><h1>${escape(words.heading)}</h1><p>${escape(words.body)}</p>${call}</body></html>`;
    return new Response(html, { status: 500, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  return async request => {
    let form: FormData;
    try {
      form = await readForm(request);
    } catch (error) {
      return new Response(null, { status: error instanceof TooLarge ? 413 : 400 });
    }
    let env: ReturnType<QuoteRouteDeps<L>["env"]>;
    try {
      env = deps.env();
    } catch (error) {
      // A broken setting must still answer with the phone, never a bare 500.
      log.error("quote: the server environment is unusable", error);
      const locale = form.get("locale");
      return unavailable(null, typeof locale === "string" && site.i18n.isLocale(locale) ? locale : site.i18n.defaultLocale);
    }
    const rawStart = form.get(START_AT_FIELD);
    const startAt = typeof rawStart === "string" && rawStart !== "" ? postedStart(rawStart) : undefined;
    if (startAt === null) {
      const locale = form.get("locale");
      const slug = form.get("location");
      log.warn("quote: a native start posted that booking.requested does not take; refused");
      if (wantsJson(request)) return json(422, { ok: false, field: START_AT_FIELD });
      return seeOther(
        href(request, typeof slug === "string" ? slug : null, typeof locale === "string" && site.i18n.isLocale(locale) ? locale : site.i18n.defaultLocale, refused(form, START_AT_FIELD, "form")),
      );
    }
    // The request's events, marked as the browser's are (`analyticsSink`).
    const cookies = request.headers.get("cookie") ?? "";
    const sinkFor = (slug: string | null) => analyticsSink({ key: env.posthogKey, host: env.posthogHost, brandId: site.brand.id }, slug, undefined, deps.qaCookie, cookies);
    const outcome = await accept(form, clientKey(request.headers, env.trustedProxy ?? DEV_TRUST), {
      insert: lead => leadStore().insert(lead),
      findSubmission: async submissionId => (await leadStore().findSubmission?.(submissionId)) ?? null,
      ...(deps.pricing ? { pricing: () => deps.pricing?.model() ?? Promise.resolve(null) } : {}),
      defer,
      notify: (lead, id) => {
        notifier ??= deps.notifier();
        return notifier.notify(lead, id);
      },
      enqueue: (lead, id, meta) => {
        const hook = leadWebhook();
        if (!hook) return;
        hook.enqueue(lead, id, meta);
        // A native start sends it now, with its booking, below.
        if (startAt !== undefined) return;
        defer(() =>
          hook.tick().then(
            () => undefined,
            error => log.error("quote: the webhook delivery after a lead failed", error),
          ),
        );
      },
      capture: (lead, formId, tags) =>
        sinkFor(lead.placeSlug).capture(EVENTS.leadSubmit, {
          form_id: formId,
          channel: channelOf(lead),
          ...(lead.messageRef ? { message_ref: lead.messageRef } : {}),
          ...tags,
        }),
      limiter: (limiter ??= new RateLimiter(env.leadRateLimit?.limit ?? 5, env.leadRateLimit?.windowMs ?? 600_000)),
      now: deps.now?.() ?? Date.now(),
      log,
    });
    const held = outcome.kind === "stored" && !outcome.duplicate && (outcome.lead.spamVerdict === "honeypot" || (outcome.lead.spamVerdict === "rate-limited" && !webhookOn()));
    if (held && outcome.kind === "stored" && env.production === false) {
      // A local stack posts every test lead from one address: say it, loudly.
      log.warn(
        `\n!!! quote (development): lead ${outcome.id} stored as ${outcome.lead.spamVerdict} and NOT sent on — no mail, no webhook.\n` +
          (outcome.lead.spamVerdict === "rate-limited"
            ? `!!! The visitor saw the thanks page. Raise LEAD_RATE_LIMIT (<count>/<seconds>, now ${env.leadRateLimit?.limit ?? 5}/${(env.leadRateLimit?.windowMs ?? 600_000) / 1000}) for a local stack.\n`
            : "!!! The visitor saw the thanks page. The hidden trap field was filled — a browser's autofill, or a test filling every field.\n"),
      );
    }
    const scripted = wantsJson(request);
    switch (outcome.kind) {
      // A suspected bot is answered exactly as a person is.
      case "stored": {
        if (startAt !== undefined) {
          const booked = await bookNative(outcome.id, outcome.lead.placeSlug, outcome.ref, startAt);
          if (booked.status === "refused") {
            if (scripted) return json(422, { ok: false, field: START_AT_FIELD, reason: booked.reason });
            return seeOther(href(request, outcome.lead.placeSlug, outcome.locale, refused(form, START_AT_FIELD, "form")));
          }
          const thanks = href(request, outcome.lead.placeSlug, outcome.locale, thanksSuffix(channelOf(outcome.lead)));
          const location = booked.status === "booked" ? `${thanks}${thanks.includes("?") ? "&" : "?"}${BOOKED_PARAM}=${encodeURIComponent(startAt)}` : thanks;
          if (!scripted) return seeOther(booked.status === "held" ? booked.pay : location);
          return json(200, { ok: true, location, lead: outcome.ref, ...(outcome.lead.price ? { cents: outcome.lead.price.cents } : {}), booking: { ...booked, start_at: startAt } });
        }
        const location = href(request, outcome.lead.placeSlug, outcome.locale, thanksSuffix(channelOf(outcome.lead)));
        const price = outcome.lead.price ? { cents: outcome.lead.price.cents } : {};
        const slot = outcome.lead.preference ? { slot: outcome.lead.preference } : {};
        return scripted ? json(200, { ok: true, location, lead: outcome.ref, ...price, ...slot }) : seeOther(location);
      }
      case "invalid": {
        const tags = submitTagsOf(form);
        // The field's role and why — never what was typed.
        const repriced = outcome.field === PRICE_CHANGED;
        const props = { form_id: outcome.formId, channel: outcome.channel, field: outcome.field, reason: repriced ? PRICE_CHANGED : "invalid", ...tags };
        if (env.posthogKey) {
          const sink = sinkFor(outcome.slug);
          defer(() => sink.capture(EVENTS.formReject, props));
        }
        if (scripted) return json(422, { ok: false, field: outcome.field, ...(repriced && outcome.cents !== undefined ? { reason: PRICE_CHANGED, cents: outcome.cents } : {}) });
        // The card's page may be a cached render still showing the old price:
        // a plain post confirms on a page that is never cached instead.
        if (repriced) return seeOther(`${CONFIRM_PATH}?${confirmQuery(site, form)}`);
        return seeOther(href(request, outcome.slug, outcome.locale, refused(form, outcome.field, outcome.channel)));
      }
      case "failed":
        return unavailable(outcome.slug, outcome.locale);
    }
  };
}
