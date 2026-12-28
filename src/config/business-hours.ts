import { env } from './env.js';

/** Working calendar used by the SLA engine (business-time.ts, Phase 2). */
export interface BusinessCalendar {
  /** ISO weekday numbers in JS convention: 0 = Sunday … 6 = Saturday */
  days: number[];
  /** Opening time, HH:mm in `tz` */
  start: string;
  /** Closing time, HH:mm in `tz` */
  end: string;
  /** Dates (YYYY-MM-DD, in `tz`) that are not business days */
  holidays: Set<string>;
  /** IANA time zone, e.g. Asia/Kolkata */
  tz: string;
}

export const businessCalendar: BusinessCalendar = Object.freeze({
  days: env.BUSINESS_DAYS,
  start: env.BUSINESS_START,
  end: env.BUSINESS_END,
  holidays: new Set(env.HOLIDAYS),
  tz: env.BUSINESS_TIMEZONE,
});
