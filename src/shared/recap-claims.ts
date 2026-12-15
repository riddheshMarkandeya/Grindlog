// The season recap's claim lines: win-rate comparisons that ride on a shown card only when they clear
// the noise bar in the positive direction. Each claim's groups, test and positive direction are fixed
// here and in the `season_recap_claims` rule; anything that fails drops out with no filler, and every
// test run is returned for the log. Pure: the server gathers the season, its goals and the season before.
import type { Played } from "./aggregate";
import { clutchStats, type ClutchGoal } from "./clutch";
import { MIN_N, NOISE_Z, STOOD_OUT_MAX, twoProportionZ } from "./noise";
import type { Coverage } from "./recap";
import type { CardName } from "./recap-cards";
import { withTeammate } from "./teammate-filter";

/** Decided matches a playlist needs this season (and in the season before, for that claim) before it is tested. */
export const CLAIM_PLAYLIST_MIN = 60;
/** Each side of a claim needs this many before its test runs. */
export const CLAIM_GROUP_MIN = MIN_N;
/** Claim lines per recap at most, strongest first. */
export const CLAIM_MAX = STOOD_OUT_MAX;

export type ClaimHost = CardName | "numbers";
/** Wins (goals, for late goals) out of n. */
export interface Side {
  k: number;
  n: number;
}
interface SeasonRef {
  id: number;
  name: string;
}
type PartialCoverage = Extract<Coverage, { partial: true }>;
interface ClaimBase {
  card: ClaimHost;
  playlistId: number;
  a: Side;
  b: Side;
}
export type RecapClaim =
  | (ClaimBase & { kind: "teammates" | "overtime" | "late_goals" })
  /** `coverage` only when tracking saw part of the season before. */
  | (ClaimBase & { kind: "previous_season"; previous: { season: SeasonRef; coverage: PartialCoverage | null } })
  /** `playlistId` is the better of the two, so the line sits under its bar; `otherPlaylistId` the one it beat. */
  | (ClaimBase & { kind: "ranked_split"; otherPlaylistId: number });
export type ClaimKind = RecapClaim["kind"];
export type DropReason = "group_min" | "below_bar" | "negative" | "host_gated" | "over_cap";
export interface ClaimLog {
  kind: ClaimKind;
  playlistId: number;
  /** `ranked_split` only: the playlist the better one was compared against. */
  otherPlaylistId?: number;
  a: Side;
  b: Side;
  z: number | null;
  kept: boolean;
  reason: DropReason | null;
}

export interface ClaimsInput {
  /** The season's counted matches. */
  counted: readonly Played[];
  /** The season's goals. */
  goals: readonly ClutchGoal[];
  /** The cards the recap shows; a claim on any other card drops. */
  shownCards: ReadonlySet<ClaimHost>;
  /** The season directly before and its counted matches; null when there's none. */
  previous: { season: SeasonRef; matches: readonly Played[]; coverage: Coverage } | null;
}

/** The kinds in the order ties between equal z go. */
const KIND_ORDER: readonly ClaimKind[] = ["teammates", "overtime", "late_goals", "previous_season", "ranked_split"];
const RANKED_DOUBLES = 11;
const RANKED_STANDARD = 13;

const decided = (ms: readonly Played[]) => ms.filter((m) => m.result !== null);
const wins = (ms: readonly Played[]): Side => ({ k: ms.filter((m) => m.result === "win").length, n: ms.length });
const byPlaylist = (ms: readonly Played[]) => Map.groupBy(decided(ms), (m) => m.playlistId);

/** A claim built and tested, before the cap. */
interface Candidate {
  claim: RecapClaim;
  z: number | null;
  reason: Exclude<DropReason, "over_cap"> | null;
}

function testClaim(claim: RecapClaim, shown: ReadonlySet<ClaimHost>): Candidate {
  const { a, b } = claim;
  if (a.n < CLAIM_GROUP_MIN || b.n < CLAIM_GROUP_MIN) return { claim, z: null, reason: "group_min" };
  const z = twoProportionZ(a.k, a.n, b.k, b.n);
  // One-sided: only a clear gain is a line; a clear drop is logged apart from noise.
  if (z !== null && z <= -NOISE_Z) return { claim, z, reason: "negative" };
  if (z === null || z < NOISE_Z) return { claim, z, reason: "below_bar" };
  return { claim, z, reason: shown.has(claim.card) ? null : "host_gated" };
}

/**
 * Your team's share of the late goals (regulation's last `LATE_SECONDS`) against its share of the other
 * clock-checked goals, overtime goals among them. Counted in goals; with no clock-checked match both sides are 0.
 */
function lateGoals(ms: readonly Played[], goals: readonly ClutchGoal[]): { a: Side; b: Side } {
  const c = clutchStats(ms, goals)?.stats.clock;
  if (!c) return { a: { k: 0, n: 0 }, b: { k: 0, n: 0 } };
  const late = c.lateScored + c.lateConceded;
  return { a: { k: c.lateScored, n: late }, b: { k: c.yourGoals - c.lateScored, n: c.yourGoals + c.theirGoals - late } };
}

/** A playlist's claims on its decided matches this season (`ms`) and, past the gate, the season before's. */
function playlistClaims(playlistId: number, ms: readonly Played[], goals: readonly ClutchGoal[], previous: ClaimsInput["previous"], before: readonly Played[]): RecapClaim[] {
  const withFriend = ms.filter((m) => !withTeammate(m.friends, "solo"));
  const solo = ms.filter((m) => withTeammate(m.friends, "solo"));
  const claims: RecapClaim[] = [
    { kind: "teammates", card: "teammates", playlistId, a: wins(withFriend), b: wins(solo) },
    { kind: "overtime", card: "closeGames", playlistId, a: wins(ms.filter((m) => m.overtime)), b: wins(ms.filter((m) => !m.overtime)) },
    { kind: "late_goals", card: "closeGames", playlistId, ...lateGoals(ms, goals) },
  ];
  if (previous && before.length >= CLAIM_PLAYLIST_MIN) {
    const coverage = previous.coverage.partial ? previous.coverage : null;
    claims.push({ kind: "previous_season", card: "numbers", playlistId, a: wins(ms), b: wins(before), previous: { season: previous.season, coverage } });
  }
  return claims;
}

/** Ranked Doubles against Ranked Standard, the better win % first (Doubles on a tie); null unless both pass the gate. */
function rankedSplit(groups: ReadonlyMap<number | null, readonly Played[]>): RecapClaim | null {
  const doubles = wins(groups.get(RANKED_DOUBLES) ?? []);
  const standard = wins(groups.get(RANKED_STANDARD) ?? []);
  if (doubles.n < CLAIM_PLAYLIST_MIN || standard.n < CLAIM_PLAYLIST_MIN) return null;
  const [a, b, playlistId, otherPlaylistId] =
    standard.k / standard.n > doubles.k / doubles.n ? [standard, doubles, RANKED_STANDARD, RANKED_DOUBLES] : [doubles, standard, RANKED_DOUBLES, RANKED_STANDARD];
  return { kind: "ranked_split", card: "numbers", playlistId, otherPlaylistId, a, b };
}

const byStrength = (x: Candidate, y: Candidate) =>
  (y.z ?? 0) - (x.z ?? 0) || KIND_ORDER.indexOf(x.claim.kind) - KIND_ORDER.indexOf(y.claim.kind) || x.claim.playlistId - y.claim.playlistId;

/**
 * The recap's claim lines, strongest first and at most `CLAIM_MAX`, with every test run for the log and which
 * playlists were tested (those under `CLAIM_PLAYLIST_MIN` decided matches are only counted).
 */
export function recapClaims(input: ClaimsInput): { claims: RecapClaim[]; tested: ClaimLog[]; playlists: { tested: number[]; under: number } } {
  const groups = byPlaylist(input.counted);
  const before = byPlaylist(input.previous?.matches ?? []);
  const ids = [...groups.keys()].filter((id): id is number => id !== null).sort((x, y) => x - y);
  const big = ids.filter((id) => (groups.get(id)?.length ?? 0) >= CLAIM_PLAYLIST_MIN);
  const split = rankedSplit(groups);
  const perPlaylist = big.flatMap((id) => playlistClaims(id, groups.get(id) ?? [], input.goals, input.previous, before.get(id) ?? []));
  const candidates = [...perPlaylist, ...(split ? [split] : [])].map((c) => testClaim(c, input.shownCards));

  const top = candidates.filter((c) => c.reason === null).sort(byStrength).slice(0, CLAIM_MAX);
  const kept = new Set(top);
  const tested = candidates.map((c): ClaimLog => {
    const { claim, z, reason } = c;
    const keep = kept.has(c);
    const other = claim.kind === "ranked_split" ? { otherPlaylistId: claim.otherPlaylistId } : {};
    return { kind: claim.kind, playlistId: claim.playlistId, ...other, a: claim.a, b: claim.b, z, kept: keep, reason: keep ? null : (reason ?? "over_cap") };
  });
  return { claims: top.map((c) => c.claim), tested, playlists: { tested: big, under: ids.length - big.length } };
}
