import type { BookingSource } from "../server/booking-source";

/**
 * `app/quote/slots/route.ts` — a place's free starts for the booking card's
 * script, fresher than the cached page it came with: `GET ?location=<slug>`
 * → `createBookingSource`'s `Slots` as the contract has them, or `{}` for no
 * native booking. Same origin: the panel's internal API is never the browser's.
 *
 * ```ts
 * export const dynamic = "force-dynamic";
 * export const GET = slotsRoute({ booking });
 * ```
 */
export function slotsRoute(deps: { booking: BookingSource }): (request: Request) => Promise<Response> {
  return async request => {
    const slug = new URL(request.url).searchParams.get("location") ?? "";
    const slots = await deps.booking.slots(slug);
    return new Response(JSON.stringify(slots ?? {}), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  };
}
