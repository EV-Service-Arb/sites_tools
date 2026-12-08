"use client";

import { cn } from "@evinvest/uikit";
import { startAtOf, type Prepay, type Slots } from "@evinvest/sites-contract";
import { START_AT_FIELD } from "../core/booking/model";
import { fillText } from "../core/lead-capture-format";
import type { LeadCaptureFlowText } from "../core/lead-capture-text";
import type { PartClassNames } from "./parts";

export type NativePart = "slotDays" | "slotDay" | "slotTimes" | "slotTime" | "slotTaken" | "slotZone" | "deposit" | "booked";

/** A start as the page offers it: its instant (posted) and its wall clock in the calendar's zone. */
interface Start {
  at: string;
  time: string;
}

/** Each day's starts as instants; a time the clocks skip is none (`startAtOf`). */
export function startsOf(slots: Slots): { date: string; starts: Start[] }[] {
  return slots.days.map(d => ({ date: d.date, starts: d.starts.flatMap(time => {
    const at = startAtOf(slots.time_zone, d.date, time);
    return at === null ? [] : [{ at, time }];
  }) }));
}

/** `mar. 9 à 10:00` — a start in the calendar's zone, the page's language. */
export function startText(at: string, slots: Pick<Slots, "time_zone">, locale: string, text: Pick<LeadCaptureFlowText, "slotAt">): string {
  const when = new Date(at);
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", timeZone: slots.time_zone }).format(when);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: slots.time_zone }).format(when);
  return fillText(text.slotAt, { day, time });
}

/** The deposit in the page's language and the deposit's own currency. */
export const prepayText = (prepay: Prepay, locale: string): string =>
  new Intl.NumberFormat(locale, { style: "currency", currency: prepay.currency, minimumFractionDigits: prepay.amount_cents % 100 === 0 ? 0 : 2 }).format(prepay.amount_cents / 100);

/** `60` → `1 h`, `90` → `1 h 30`, `45` → `45 min`. */
function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/** Hidden, as `LeadSteps` hides a screen: an inline style the no-script rule overrides. */
const OFF = { display: "none" } as const;
/** Without a script every day's times are there at once, under its heading; the strip, which needs one, is not. */
const NO_SCRIPT = "<style>[data-native-day]{display:flex!important}[data-native-strip]{display:none!important}</style>";

/**
 * A native slot: a strip of days (how many starts each has free, a full one
 * greyed) over the chosen day's times, each a radio posting `start_at` — so
 * without a script every day's times are a list the form posts as is. A start
 * the panel refused since (`taken`) is struck, and the one nearest after it ringed.
 */
export function NativeSlotField(props: {
  slots: Slots;
  locale: string;
  text: LeadCaptureFlowText;
  day: string | undefined;
  value: string | undefined;
  taken: readonly string[];
  /** The start the panel just refused, for the message over the times; `true`: refused, which one unknown. */
  refused: string | true | null;
  required: boolean;
  onDay: (date: string) => void;
  onPick: (at: string, radio: HTMLInputElement) => void;
  classNames?: PartClassNames<NativePart | "label"> | undefined;
}) {
  const { slots, locale, text, classNames: c } = props;
  const days = startsOf(slots);
  const free = (d: (typeof days)[number]) => d.starts.filter(s => !props.taken.includes(s.at));
  const day = props.day ?? days.find(d => free(d).length > 0)?.date;
  const noon = (date: string) => new Date(`${date}T12:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" });
  const weekday = fmt({ weekday: "short" });
  const dayNumber = fmt({ day: "numeric" });
  const long = fmt({ weekday: "long", day: "numeric", month: "long" });
  const upper = (s: string) => s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
  const refusedAt = typeof props.refused === "string" ? props.refused : null;
  const nearest = refusedAt === null ? undefined : days.flatMap(free).find(s => s.at > refusedAt);
  const city = slots.time_zone.split("/").at(-1)?.replaceAll("_", " ") ?? slots.time_zone;
  return (
    <div className="flex flex-col gap-4">
      <noscript dangerouslySetInnerHTML={{ __html: NO_SCRIPT }} />
      {props.refused !== null && (
        <div role="alert" className={cn("flex flex-col gap-1 rounded-[var(--control-radius)] border border-accent-error bg-accent-error/10 p-3 text-sm text-ink", c?.slotTaken)}>
          <p className="font-semibold">{refusedAt !== null ? fillText(text.slotTaken, { slot: upper(startText(refusedAt, slots, locale, text)) }) : text.slotTakenGeneric}</p>
          {nearest && <p>{fillText(text.slotTakenNearest, { slot: startText(nearest.at, slots, locale, text) })}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className={cn("text-lg font-semibold text-ink", c?.label)}>{text.slotWhen}</p>
        <p className={cn("text-sm text-ink-soft", c?.slotZone)}>{fillText(text.slotZone, { city, duration: durationText(slots.duration_minutes) })}</p>
      </div>
      <div data-native-strip="" role="group" aria-label={text.slotWhen} className={cn("-mx-1 flex gap-2 overflow-x-auto px-1 pb-1", c?.slotDays)}>
        {days.map(d => {
          const n = free(d).length;
          return (
            <button
              key={d.date}
              type="button"
              disabled={n === 0}
              aria-pressed={d.date === day}
              onClick={() => props.onDay(d.date)}
              className={cn(
                "flex min-w-16 shrink-0 flex-col items-center rounded-[var(--control-radius)] border border-input px-2 py-1.5 text-ink",
                "aria-pressed:border-primary aria-pressed:bg-hover disabled:cursor-default disabled:opacity-40",
                c?.slotDay,
              )}
            >
              <span className="text-xs">{weekday.format(noon(d.date))}</span>
              <span className="text-xl font-semibold leading-6">{dayNumber.format(noon(d.date))}</span>
              <span className="text-[11px] text-ink-soft">{n === 0 ? text.slotFull : fillText(text.slotFree, { n: String(n) })}</span>
            </button>
          );
        })}
      </div>
      {days.map(d => (
        <fieldset key={d.date} data-native-day={d.date} style={d.date === day ? undefined : OFF} className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-ink">{fillText(text.slotDay, { day: upper(long.format(noon(d.date))), n: String(free(d).length) })}</legend>
          <div className={cn("grid grid-cols-4 gap-2 sm:grid-cols-6", c?.slotTimes)}>
            {d.starts.map(s => {
              const gone = props.taken.includes(s.at);
              return (
                <label key={s.at} className="relative block">
                  <input
                    type="radio"
                    name={START_AT_FIELD}
                    value={s.at}
                    required={props.required}
                    disabled={gone}
                    checked={props.value === s.at}
                    onChange={e => props.onPick(s.at, e.currentTarget)}
                    data-lead-field={START_AT_FIELD}
                    className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
                  />
                  <span
                    className={cn(
                      "flex min-h-11 items-center justify-center rounded-[var(--control-radius)] border border-input text-ink tabular-nums transition-colors",
                      "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-on-primary peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
                      "peer-disabled:bg-muted peer-disabled:text-ink-soft peer-disabled:line-through",
                      s.at === nearest?.at && props.value !== s.at && "border-2 border-primary",
                      c?.slotTime,
                    )}
                  >
                    {s.time}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/**
 * A native start the panel gave (`booked`), or asked for with no word back
 * (`pending`: the call confirms it): the slot, what comes next, what was
 * asked and where, and the number to change it by.
 */
export function NativeBooked(props: {
  booking: { status: "booked" | "pending"; start_at: string };
  slots: Pick<Slots, "time_zone">;
  locale: string;
  text: LeadCaptureFlowText;
  /** The need and the address as the visitor gave them, each a line when known. */
  lines: readonly string[];
  phone: string | null;
  className?: string | undefined;
}) {
  const { booking, text, slots, locale } = props;
  const when = new Date(booking.start_at);
  const day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "short", timeZone: slots.time_zone }).format(when);
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: slots.time_zone }).format(when);
  return (
    <div data-native-booked={booking.status} className={cn("flex flex-col gap-3", props.className)}>
      {booking.status === "booked" ? (
        <>
          <p className="font-serif text-2xl font-bold text-ink">{text.bookedTitle}</p>
          <p className="text-xl font-semibold text-primary-ink">{`${day.charAt(0).toLocaleUpperCase(locale)}${day.slice(1)} · ${time}`}</p>
          <p className="text-ink-soft">{text.bookedLede}</p>
        </>
      ) : (
        <p className="text-ink">{fillText(text.bookedPending, { slot: startText(booking.start_at, slots, locale, text) })}</p>
      )}
      {props.lines.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-[var(--control-radius)] bg-muted p-3 text-sm text-ink">
          {props.lines.map(line => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {props.phone !== null && (
        <p className="text-sm text-ink-soft">
          {text.bookedChange}{" "}
          <a href={`tel:${props.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-primary-ink underline underline-offset-2">
            {props.phone}
          </a>
        </p>
      )}
    </div>
  );
}

/** Before the submit when the calendar takes a deposit: how much, what is left, how long the slot is kept. */
export function NativeDeposit(props: { prepay: Prepay; rest: string | null; locale: string; text: LeadCaptureFlowText; className?: string | undefined }) {
  const { text } = props;
  return (
    <div className={cn("flex flex-col gap-1 rounded-[var(--control-radius)] border border-border bg-muted p-4 text-sm text-ink-soft", props.className)}>
      <p className="text-base font-semibold text-ink">{fillText(text.depositTitle, { amount: prepayText(props.prepay, props.locale) })}</p>
      {props.rest !== null && (
        <p className="flex justify-between">
          <span>{text.depositRest}</span>
          <span className="font-semibold text-ink">{props.rest}</span>
        </p>
      )}
      <p>{text.depositHold}</p>
    </div>
  );
}
