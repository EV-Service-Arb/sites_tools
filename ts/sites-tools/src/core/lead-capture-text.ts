import type { LeadCaptureMessengerText } from "./messenger-text";

/**
 * Every word `LeadCapture` prints. Plain strings, not the copy contract's
 * `Said<F>`: the form is a client island, and a function cannot cross from a
 * server page into it. A sentence that quotes something names it in braces —
 * `{need}`, `{day}`, `{time}` — and the component fills it in.
 *
 * The kit ships French and English (`LEAD_CAPTURE_TEXT`) so every brand asks
 * in the same words and an experiment's arms differ only in what it tests; a
 * brand overrides a key by spreading: `{ ...LEAD_CAPTURE_TEXT.fr, submit: "…" }`.
 *
 * The flows' words (`LeadCaptureFlowText`) are optional here so a brand's own
 * text object written before them still type-checks; a key left out falls
 * back to the kit's, in the page's language (`flowTextOf`). The `messenger`
 * variants' words (`LeadCaptureMessengerText`) likewise (`messengerTextOf`),
 * their defaults in `LEAD_CAPTURE_MESSENGER_TEXT` — not spread in here: this
 * module reaches the client island, and only a variant's chunk needs them.
 */
export interface LeadCaptureText extends Partial<LeadCaptureFlowText>, Partial<LeadCaptureMessengerText> {
  title: string;
  lede: string;
  needLabel: string;
  /** Re-opens a need chosen for the visitor. */
  needChange: string;
  localityLabel: string;
  /** Names the row of communes a tap fills the locality from. */
  servedLabel: string;
  phoneLabel: string;
  /**
   * Under a number that does not read as one, once the visitor leaves the
   * field — a hint while typing; the submit is blocked by `phoneInvalid`.
   */
  phoneHint: string;
  /** Blocks the submit: a number the server would refuse. */
  phoneInvalid: string;
  /** Blocks the submit: a required field left empty — the browser's own words are its UI language, not the page's. */
  required: string;
  /** Blocks the submit: no need picked. */
  needRequired: string;
  /** Blocks the callback: the consent box unticked. */
  consentRequired: string;
  /** The server refused a field the form cannot word better (a brand's own). */
  fieldInvalid: string;
  /** The server refused the request without naming a field. */
  formInvalid: string;
  /** On the submit while the script posts the form. */
  sending: string;
  /** The post got no answer — the lead may be stored already: a retry cannot make a second one. */
  networkError: string;
  /** No answer in time: it may have arrived — a retry cannot make a second lead. */
  timeoutError: string;
  /** Beside the two above: sends the same lead again. */
  retry: string;
  nameLabel: string;
  /**
   * Shown in the empty field. None by default: a placeholder is not a label —
   * the label stays (visually hidden under `labels="hidden"`) for a brand
   * whose design draws placeholders instead.
   */
  localityPlaceholder?: string | undefined;
  phonePlaceholder?: string | undefined;
  namePlaceholder?: string | undefined;
  /** The submit of a priced need once its price is shown, `{price}` that price ("Réserver · prix fixe {price}"). None by default: `bookSubmit` stays. */
  bookSubmitPrice?: string | undefined;
  /** In `steps`, the end of the answers once the need's price is shown, `{price}` that price ("{price} TTC"). None by default: the answers say no price. */
  answersPrice?: string | undefined;
  /** After an optional field's label. */
  optional: string;
  submit: string;
  privacy: string;
  /** Heads the other ways to reach the business. */
  otherChannels: string;
  call: string;
  whatsapp: string;
  sms: string;
  callback: string;
  callbackLede: string;
  /** Posted with the callback and kept with the lead word for word: what was agreed to. */
  callbackConsent: string;
  callbackSubmit: string;
  /** The WhatsApp and SMS message, `{need}` the need's label. */
  message: string;
  /** The same when no need is known. */
  messageGeneric: string;
  /** When closed: the next opening, from the place's real hours only. */
  openingToday: string;
  openingTomorrow: string;
  /** `{day}` is the weekday in the page's language. */
  openingLater: string;
  /** The honeypot's label — read only by a bot filling every field. */
  honeypotLabel: string;
}

/**
 * What the `estimate` and `fixed` flows, the photos ask and the booking
 * print — and every word added since (the compact price, the steps): optional
 * in `LeadCaptureText`, so a brand's text from before them still type-checks.
 */
export interface LeadCaptureFlowText {
  /** Heads the live price. */
  priceTitle: string;
  /** In place of the price until every input is answered. */
  pricePending: string;
  /** Under the price: what it includes and when it is paid. */
  priceNote: string;
  /** The breakdown's first line: the need's base. */
  priceBase: string;
  priceRounding: string;
  priceMinimum: string;
  /** The submit of a priced need, until its price is shown (`bookSubmitPrice` then, when the brand has it). */
  bookSubmit: string;
  /** The in-card success of a priced lead; `{price}` the server's. */
  sentPrice: string;
  /** After a priced lead with a `manual` booking: the slot is set by a call. */
  slotCallback: string;
  /** The price changed under the form: `{price}` the fresh one, `{shown}` the one shown; the submit confirms it. */
  priceChanged: string;
  /** The same, without a script — the page shows the fresh price for the answers given again. */
  priceChangedGeneric: string;
  /** Opens the place's booking page (`link`, `cal_com`). */
  bookCta: string;
  /** Under it, for a provider the number cannot be handed to (Google): type the same one there. */
  bookPhoneHint: string;
  /** Under it: the call still comes if the visitor books nothing. */
  bookNote: string;
  /** Once the provider says the slot is booked. */
  booked: string;
  /** `manual`: the optional preference, its day and part of the day. */
  preferTitle: string;
  /** The preferred day's tiles: today's and tomorrow's names, over their weekday. */
  slotToday: string;
  slotTomorrow: string;
  preferDay: string;
  preferPart: string;
  partMorning: string;
  partAfternoon: string;
  partEvening: string;
  preferSubmit: string;
  /** After the preference is sent. */
  preferSent: string;
  /** The preference did not reach the site; the call is still coming. */
  preferFailed: string;
  /** A `quote` need that is priced from photos: the ask, and its WhatsApp link. */
  photosTitle: string;
  photosLede: string;
  photosCta: string;
  /** The WhatsApp message, `{need}` the need's label. */
  photosMessage: string;
  /** The answer an estimate's question may offer (`EstimateQuestion.unknown`): the lead becomes a quote. */
  estimateUnknown: string;
  /** `price="compact"`: the one line, `{price}` the total. */
  priceLine: string;
  /** `price="compact"` with a `taxCredit`: after the line, `{price}` what is left to pay. */
  priceTaxCredit: string;
  /** `price="compact"`: opens how the price was reached. */
  priceDetail: string;
  /** `layout="steps"`: the screen read out, `{n}` of `{total}` — never drawn, the bar is. */
  stepProgress: string;
  /** The same before the intro is answered, when how many screens follow is not known yet: `{n}` only. */
  stepProgressOpen: string;
  /** `layout="steps"`: back one screen. */
  stepBack: string;
  /** `layout="steps"`: on to the next screen, from a field that is typed (the postcode). */
  stepNext: string;
  /** A native slot (`slots`): heads the days. */
  slotWhen: string;
  /** Beside it: `{city}` the calendar's zone by its city, `{duration}` how long a visit is. */
  slotZone: string;
  /** Under a day of the strip: `{n}` starts free. */
  slotFree: string;
  /** Under a day with none. */
  slotFull: string;
  /** Heads a day's times: `{day}` the date in full, `{n}` starts free. */
  slotDay: string;
  /** A start in words: `{day}` the weekday and date, `{time}` the clock. */
  slotAt: string;
  /** The panel gave the start to another: `{slot}` it. */
  slotTaken: string;
  /** Under it: `{slot}` the nearest free one after it. */
  slotTakenNearest: string;
  /** A start refused, which one not known (the plain post came back). */
  slotTakenGeneric: string;
  /** The slot screen's button: `{slot}` the start chosen. */
  slotNext: string;
  /** The submit of a native booking: `{slot}` the start. */
  nativeSubmit: string;
  /** The same with a deposit: `{amount}` it. */
  nativePay: string;
  /** Heads the deposit: `{amount}` it. */
  depositTitle: string;
  /** What is left to pay on the day, beside the price less the deposit (a priced need only). */
  depositRest: string;
  /** How long the slot is kept while the visitor pays. */
  depositHold: string;
  /** Under the submit: who takes the card. */
  depositVia: string;
  /** A native slot given: the heading. */
  bookedTitle: string;
  /** Under the slot: what happens next. */
  bookedLede: string;
  /** Before the number to change or cancel by. */
  bookedChange: string;
  /** The request is in, the panel's word on the slot not yet: the call confirms it. `{slot}` the start asked. */
  bookedPending: string;
}

const FR_FLOW: LeadCaptureFlowText = {
  priceTitle: "Votre prix",
  pricePending: "Répondez aux questions pour voir le prix.",
  priceNote: "Prix TTC pour ces réponses, payé après la prestation.",
  priceBase: "Prix de base",
  priceRounding: "Arrondi",
  priceMinimum: "Minimum de prestation",
  bookSubmit: "Réserver",
  sentPrice: "Demande enregistrée au prix de {price}.",
  slotCallback: "Nous vous rappelons pour fixer le créneau.",
  priceChanged: "Le prix a changé : {price} au lieu de {shown}. Confirmez pour envoyer votre demande à ce prix.",
  priceChangedGeneric: "Le prix a changé depuis l’affichage de la page. Vérifiez le nouveau prix et confirmez.",
  bookCta: "Choisir un créneau",
  bookPhoneHint: "Indiquez le même numéro de téléphone en réservant : il relie le créneau à votre demande.",
  bookNote: "Sinon, nous vous rappelons pour fixer le créneau.",
  booked: "Créneau réservé. Merci !",
  preferTitle: "Une préférence pour le créneau ? (facultatif)",
  slotToday: "Aujourd’hui",
  slotTomorrow: "Demain",
  preferDay: "Jour",
  preferPart: "Moment de la journée",
  partMorning: "Matin",
  partAfternoon: "Après-midi",
  partEvening: "Soir",
  preferSubmit: "Envoyer ma préférence",
  preferSent: "Préférence notée : nous en tenons compte en vous rappelant.",
  preferFailed: "Votre préférence n’a pas pu être envoyée. Nous vous rappelons quand même pour fixer le créneau.",
  photosTitle: "Envoyez des photos",
  photosLede: "Pour ce besoin, quelques photos nous permettent de vous donner un prix juste.",
  photosCta: "Envoyer des photos sur WhatsApp",
  photosMessage: "Bonjour, voici des photos pour : {need}.",
  estimateUnknown: "Je ne sais pas",
  priceLine: "Votre prix : {price}",
  priceTaxCredit: "{price} après crédit d’impôt",
  priceDetail: "Détail",
  stepProgress: "Étape {n}/{total}",
  stepProgressOpen: "Étape {n}",
  stepBack: "Retour",
  stepNext: "Continuer",
  slotWhen: "Quand ?",
  slotZone: "heure de {city} · rendez-vous de {duration}",
  slotFree: "{n} libres",
  slotFull: "complet",
  slotDay: "{day} · {n} créneaux libres",
  slotAt: "{day} à {time}",
  slotTaken: "{slot} vient d’être réservé.",
  slotTakenNearest: "Choisissez un autre créneau : le plus proche est {slot}. Vos coordonnées sont gardées.",
  slotTakenGeneric: "Ce créneau vient d’être réservé. Choisissez-en un autre : vos coordonnées sont gardées.",
  slotNext: "Continuer · {slot}",
  nativeSubmit: "Réserver · {slot}",
  nativePay: "Payer {amount} et réserver",
  depositTitle: "Acompte {amount} par carte · déduit du prix",
  depositRest: "Reste sur place",
  depositHold: "Votre créneau est gardé 15 min pendant le paiement.",
  depositVia: "Paiement par carte via Stripe",
  bookedTitle: "C’est réservé.",
  bookedLede: "Nous vous appelons avant de venir.",
  bookedChange: "Modifier ou annuler :",
  bookedPending: "Demande reçue pour {slot} : nous vous appelons pour confirmer le créneau.",
};

const EN_FLOW: LeadCaptureFlowText = {
  priceTitle: "Your price",
  pricePending: "Answer the questions to see the price.",
  priceNote: "Price incl. VAT for these answers, paid after the job.",
  priceBase: "Base price",
  priceRounding: "Rounding",
  priceMinimum: "Minimum charge",
  bookSubmit: "Book",
  sentPrice: "Request saved at {price}.",
  slotCallback: "We will call you to set the slot.",
  priceChanged: "The price has changed: {price} instead of {shown}. Confirm to send your request at this price.",
  priceChangedGeneric: "The price has changed since the page was shown. Check the new price and confirm.",
  bookCta: "Pick a slot",
  bookPhoneHint: "Enter the same phone number when you book: it links the slot to your request.",
  bookNote: "Otherwise we will call you to set the slot.",
  booked: "Slot booked. Thank you!",
  preferTitle: "A preferred slot? (optional)",
  slotToday: "Today",
  slotTomorrow: "Tomorrow",
  preferDay: "Day",
  preferPart: "Time of day",
  partMorning: "Morning",
  partAfternoon: "Afternoon",
  partEvening: "Evening",
  preferSubmit: "Send my preference",
  preferSent: "Noted: we will keep it in mind when we call.",
  preferFailed: "Your preference could not be sent. We will still call you to set the slot.",
  photosTitle: "Send photos",
  photosLede: "For this job, a few photos let us give you a fair price.",
  photosCta: "Send photos on WhatsApp",
  photosMessage: "Hello, here are photos for: {need}.",
  estimateUnknown: "I don’t know",
  priceLine: "Your price: {price}",
  priceTaxCredit: "{price} after tax credit",
  priceDetail: "Details",
  stepProgress: "Step {n} of {total}",
  stepProgressOpen: "Step {n}",
  stepBack: "Back",
  stepNext: "Continue",
  slotWhen: "When?",
  slotZone: "{city} time · {duration} visit",
  slotFree: "{n} free",
  slotFull: "full",
  slotDay: "{day} · {n} slots free",
  slotAt: "{day} at {time}",
  slotTaken: "{slot} was just booked.",
  slotTakenNearest: "Pick another slot: the nearest is {slot}. Your details are kept.",
  slotTakenGeneric: "That slot was just booked. Pick another: your details are kept.",
  slotNext: "Continue · {slot}",
  nativeSubmit: "Book · {slot}",
  nativePay: "Pay {amount} and book",
  depositTitle: "{amount} deposit by card · taken off the price",
  depositRest: "Left to pay on the day",
  depositHold: "Your slot is held for 15 min while you pay.",
  depositVia: "Card payment via Stripe",
  bookedTitle: "You’re booked.",
  bookedLede: "We call you before we come.",
  bookedChange: "To change or cancel:",
  bookedPending: "Request received for {slot}: we will call you to confirm the slot.",
};

const FR: LeadCaptureText = {
  ...FR_FLOW,
  title: "Recevoir un prix",
  lede: "Réponse rapide, sans engagement.",
  needLabel: "Votre besoin",
  needChange: "Modifier",
  localityLabel: "Code postal",
  servedLabel: "Communes desservies",
  phoneLabel: "Téléphone",
  phoneHint: "Vérifiez le numéro : 06 12 34 56 78 ou +33 6 12 34 56 78.",
  phoneInvalid: "Ce numéro n’est pas valide. Exemple : 06 12 34 56 78 ou +33 6 12 34 56 78.",
  required: "Ce champ est obligatoire.",
  needRequired: "Choisissez votre besoin.",
  consentRequired: "Cochez la case pour que nous puissions vous rappeler.",
  fieldInvalid: "Vérifiez ce champ.",
  formInvalid: "Votre demande n’a pas pu être envoyée. Vérifiez le formulaire.",
  sending: "Envoi…",
  networkError: "Pas de réponse du serveur. Vérifiez votre connexion et réessayez : votre demande ne sera pas envoyée deux fois.",
  timeoutError: "Le serveur ne répond pas. Réessayez : votre demande ne sera pas envoyée deux fois.",
  retry: "Réessayer",
  nameLabel: "Nom",
  optional: "facultatif",
  submit: "Recevoir le prix",
  privacy: "Votre numéro ne sert qu’à vous répondre.",
  otherChannels: "Ou contactez-nous",
  call: "Appeler",
  whatsapp: "WhatsApp",
  sms: "SMS",
  callback: "Rappelez-moi",
  callbackLede: "Laissez votre numéro, nous vous rappelons.",
  callbackConsent: "J’accepte d’être rappelé·e à ce numéro au sujet de ma demande.",
  callbackSubmit: "Être rappelé",
  message: "Bonjour, j’ai besoin de : {need}.",
  messageGeneric: "Bonjour, je souhaite un devis.",
  openingToday: "Nous vous rappelons dès {time}.",
  openingTomorrow: "Nous vous rappelons demain dès {time}.",
  openingLater: "Nous vous rappelons {day} dès {time}.",
  honeypotLabel: "Site web",
};

const EN: LeadCaptureText = {
  ...EN_FLOW,
  title: "Get a price",
  lede: "A quick answer, no commitment.",
  needLabel: "What you need",
  needChange: "Change",
  localityLabel: "Postcode",
  servedLabel: "Towns we serve",
  phoneLabel: "Phone",
  phoneHint: "Check the number: 06 12 34 56 78 or +33 6 12 34 56 78.",
  phoneInvalid: "This number is not valid. For example: 06 12 34 56 78 or +33 6 12 34 56 78.",
  required: "This field is required.",
  needRequired: "Choose what you need.",
  consentRequired: "Tick the box so we can call you back.",
  fieldInvalid: "Check this field.",
  formInvalid: "Your request could not be sent. Check the form.",
  sending: "Sending…",
  networkError: "No answer from the server. Check your connection and try again: your request will not be sent twice.",
  timeoutError: "The server is not answering. Try again: your request will not be sent twice.",
  retry: "Try again",
  nameLabel: "Name",
  optional: "optional",
  submit: "Get the price",
  privacy: "Your number is used only to answer you.",
  otherChannels: "Or reach us",
  call: "Call",
  whatsapp: "WhatsApp",
  sms: "Text",
  callback: "Call me back",
  callbackLede: "Leave your number and we will call you back.",
  callbackConsent: "I agree to be called back on this number about my request.",
  callbackSubmit: "Call me back",
  message: "Hello, I need: {need}.",
  messageGeneric: "Hello, I would like a quote.",
  openingToday: "We call you back from {time}.",
  openingTomorrow: "We call you back tomorrow from {time}.",
  openingLater: "We call you back on {day} from {time}.",
  honeypotLabel: "Website",
};

export const LEAD_CAPTURE_TEXT: Readonly<Record<"fr" | "en", LeadCaptureText>> = { fr: FR, en: EN };

/** The flows' words for a page: the brand's, else the kit's in its language (English for `en*`, French otherwise). */
export function flowTextOf(text: LeadCaptureText, locale: string): LeadCaptureFlowText {
  const kit = locale.startsWith("en") ? EN_FLOW : FR_FLOW;
  const out: LeadCaptureFlowText = { ...kit };
  for (const key of Object.keys(kit) as (keyof LeadCaptureFlowText)[]) {
    const own = text[key];
    if (own !== undefined) out[key] = own;
  }
  return out;
}
