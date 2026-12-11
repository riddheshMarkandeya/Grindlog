// Query parameters as the API accepts them. They check what the query logic trusts: a day is a
// real `YYYY-MM-DD`, a number is a whole number, a filter is one the logic knows.
import { z } from "zod";
import type { PeriodSpec } from "../periods";
import { isHidden, type PlaylistFilter } from "../playlist-filter";
import { pairKey, type TeammateFilter } from "../teammate-filter";
import { METRIC_IDS, WINDOWS, type WindowChoice } from "../trends";
import { boolParam, pageFilter, windowParam } from "./settings";

export const wholeId = z.string().regex(/^\d{1,9}$/).transform(Number);

/**
 * `classic | duel | extra | classic-ranked | classic-casual | private | <playlist id>`, classic when left out.
 * A hidden or tournament playlist can't be picked singly.
 */
export const filterParam = z
  .union([
    pageFilter,
    wholeId.refine((id) => !isHidden(id), "hidden playlist").transform((playlist) => ({ playlist })),
  ])
  .default("classic") satisfies z.ZodType<PlaylistFilter, string | undefined>;

const friendId = z.string().max(100).regex(/^[^|,]+\|[^,]*\|[^,]*$/);

/**
 * `solo`, or one or two friends' PrimaryIds (`Platform|id|split`, so at least two bars) joined by
 * ",", anyone when left out. A pair is sorted into its key order, so either order is one value.
 * An id that isn't a friend just matches nothing; the client decides what the dropdown offers.
 */
export const teammateParam = z
  .union([
    z.literal("solo"),
    z
      .string()
      .max(201)
      .transform((v) => v.split(","))
      .pipe(z.union([z.tuple([friendId]), z.tuple([friendId, friendId]).refine(([a, b]) => a !== b, "the same friend twice")]))
      .transform((ids) => ({ friends: ids.length === 2 ? pairKey(...ids) : ids })),
  ])
  .optional()
  .transform((f): TeammateFilter => f ?? "anyone") satisfies z.ZodType<TeammateFilter, string | undefined>;

// From 1000 on: Date maps years 0-99 onto 1900-1999, so an early day would land in the wrong century.
export const dayParam = z.iso.date().refine((day) => day >= "1000-01-01", "year before 1000");

// From 1000 on: Date maps years 0-99 onto 1900-1999.
export const playedDaysParams = z.object({
  year: z.string().regex(/^[1-9]\d{3}$/).transform(Number),
  filter: filterParam,
  with: teammateParam,
});

export const filterOnly = z.object({ filter: filterParam, with: teammateParam });

export const sessionsParams = z
  .object({ filter: filterParam, with: teammateParam, from: dayParam, to: dayParam })
  .refine((p) => p.from <= p.to, { message: "from after to", path: ["to"] });

export const monthsParams = z.object({ filter: filterParam, with: teammateParam, before: dayParam });

// The Trends By match window: the page sends its setting ("auto" or a window), so the cached period is keyed by it.
const common = { filter: filterParam, with: teammateParam, window: windowParam.default("auto") };

export const periodParams = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.enum(["day", "week", "month", "year"]), day: dayParam, ...common }),
    z.object({ kind: z.literal("season"), season: wholeId, ...common }),
    z.object({ kind: z.enum(["last7", "last30", "this_year", "all"]), ...common }),
  ])
  .transform((p): { spec: PeriodSpec; filter: PlaylistFilter; with: TeammateFilter; window: WindowChoice } => {
    const rest = { filter: p.filter, with: p.with, window: p.window };
    switch (p.kind) {
      case "season":
        return { spec: { kind: "season", id: p.season }, ...rest };
      case "day":
      case "week":
      case "month":
      case "year":
        return { spec: { kind: p.kind, day: p.day }, ...rest };
      default:
        return { spec: { kind: p.kind }, ...rest };
    }
  });

/**
 * `GET /api/range`'s own params, beside the period's (parsed by `periodParams`): the charted metric, and the window
 * the period resolved to (never "auto", so the range can't fit a different window than the line).
 */
export const rangeParams = z.object({
  metric: z.enum(METRIC_IDS),
  window: windowParam.pipe(z.literal(WINDOWS)),
});

/** `POST /api/autostart?on=true|false`: switch the logon task on or off. */
export const autostartParams = z.object({ on: boolParam }).strict();

/** `POST /api/update/install?version=X`: install the update now available, once it's safe. */
export const updateInstallParams = z.object({ version: z.string().min(1) }).strict();
/** `POST /api/update/auto-apply?on=true|false` */
export const autoApplyParams = z.object({ on: boolParam }).strict();
/** `POST /api/update/check`: no params. */
export const updateCheckParams = z.object({}).strict();

/** `POST /api/stats-setup/fix?port=1`: `port=1` is consent to move a custom WebPort to the tracker's. */
export const statsSetupParams = z.object({ port: z.literal("1").optional() }).strict();

/**
 * `GET /api/tray?ack=<n>&instance=<run>`: the highest notice id the tray has shown (0 before any), and
 * the tracker run that numbered it, from the last answer; both absent before the tray's first answer.
 */
export const trayParams = z
  .object({ ack: wholeId.optional(), instance: z.string().regex(/^[0-9a-z]{1,32}$/).optional() })
  .strict()
  .transform(({ ack, instance }) => (ack !== undefined && instance !== undefined ? { id: ack, instance } : null));
export type TrayAck = NonNullable<z.output<typeof trayParams>>;
