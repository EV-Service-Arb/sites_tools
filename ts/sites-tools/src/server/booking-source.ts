import "server-only";
import { slotsOf, slotsPath, type Slots } from "@evinvest/sites-contract";
import { DEFAULT_TIME_ZONE } from "../core/place/hours";
import { sitesPanelBrand } from "./env";
import { isEmptyObject } from "./fetched";

/**
 * What a landing reads from sites_panel for native booking (`/api/internal`,
 * no assertion): a place's free starts and a held lead's pay link. Never
 * throws on the source — a visitor is never shown a 500 for it.
 */
export interface BookingSource {
  /**
   * `slotsOf` the place's free starts, `days` from today; `null` — no
   * native booking offered — for a place in no calendar (`{}`), an answer not
   * the contract's, a source down or slower than `timeoutMs`, or no
   * `SITES_PANEL_INTERNAL_URL`. Cached `revalidateSeconds` on the fetch (a
   * page reading it revalidates as often): a taken start is the panel's to
   * refuse (`slot_taken`) whatever a page showed.
   */
  slots(slug: string): Promise<Slots | null>;
  /** Where a held booking's deposit is paid: `held` with the URL, `not_held` (booked, or never held), or `down`. */
  payLink(leadRef: string): Promise<PayLink>;
}

export type PayLink = { kind: "held"; url: string } | { kind: "not_held" } | { kind: "down"; detail: string };

export interface BookingSourceOptions {
  /** 15 by default. */
  revalidateSeconds?: number;
  /** 3 s by default. */
  timeoutMs?: number;
  /** Days read from today in `timeZone` (1–31); 14 by default. */
  days?: number;
  /** Whose "today" the read starts on; the calendar's own zone is in the answer. `Europe/Paris` by default. */
  timeZone?: string;
  fetch?: typeof fetch;
  now?: () => number;
  log?: Pick<Console, "error">;
}

export function createBookingSource(site: { brand: { id: string }; placeSlugs: readonly string[] }, options: BookingSourceOptions = {}): BookingSource {
  const revalidate = options.revalidateSeconds ?? 15;
  const timeoutMs = options.timeoutMs ?? 3_000;
  const days = options.days ?? 14;
  const timeZone = options.timeZone ?? DEFAULT_TIME_ZONE;
  const get = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const log = options.log ?? console;
  if (!Number.isInteger(days) || days < 1 || days > 31) throw new Error(`createBookingSource: days is 1 to 31, got ${days}`);
  const base = () => sitesPanelBrand(site, process.env);
  const signal = () => AbortSignal.timeout(timeoutMs);

  const read = async (origin: string, slug: string): Promise<Slots | null> => {
    const from = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now());
    try {
      // slotsPath is the whole path from the origin, /api/internal included.
      // Next's extension of fetch's init; plain fetch ignores it.
      const init: RequestInit & { next: { revalidate: number } } = { next: { revalidate }, signal: signal() };
      const response = await get(new URL(slotsPath(site.brand.id, slug, from, days), origin), init);
      if (!response.ok) {
        log.error(`slots ${slug}: source answered ${response.status}; no native booking offered`);
        return null;
      }
      const body: unknown = await response.json();
      const slots = slotsOf(body);
      if (slots === null && !isEmptyObject(body)) log.error(`slots ${slug}: an answer not the contract's; no native booking offered`);
      return slots;
    } catch (cause) {
      log.error(`slots ${slug}: source unreachable; no native booking offered`, cause);
      return null;
    }
  };

  return {
    slots(slug) {
      const origin = base();
      return origin === null || !site.placeSlugs.includes(slug) ? Promise.resolve(null) : read(origin, slug);
    },

    async payLink(leadRef) {
      const brand = base();
      if (brand === null) return { kind: "down", detail: "SITES_PANEL_INTERNAL_URL is not set" };
      try {
        const response = await get(`${brand}/leads/${encodeURIComponent(leadRef)}/pay`, { cache: "no-store", signal: signal() });
        const body: unknown = await response.json().catch(() => null);
        const field = (k: string) => (typeof body === "object" && body !== null ? (body as Record<string, unknown>)[k] : undefined);
        const url = field("url");
        if (response.ok && typeof url === "string" && /^https?:\/\//.test(url)) return { kind: "held", url };
        if (response.status === 404 && field("error") === "not_held") return { kind: "not_held" };
        return { kind: "down", detail: `answered ${response.status}${body === null ? " without JSON" : ""}` };
      } catch (cause) {
        return { kind: "down", detail: `unreachable (${cause instanceof Error ? cause.message : String(cause)})` };
      }
    },
  };
}
