export const manilaDate = (d: Date = new Date()) =>
  d.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

// The posting date (15th or last day of the month) that a date falls under
export function cutoffFor(date: string) {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const day = d <= 15 ? 15 : new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${day}`;
}

// The coop term: December 15, 2026 to November 30, 2027
export const TERM_START = "2026-12-15";
export const TERM_END = "2027-11-30";

export function postingDates() {
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const month = new Date(Date.UTC(2026, 11 + i, 1)).toISOString().slice(0, 7);
    out.push(`${month}-15`, cutoffFor(`${month}-16`));
  }
  return out;
}

// The posting date to preselect, kept inside the term
export function currentPostingDate() {
  const d = cutoffFor(manilaDate());
  return d < TERM_START ? TERM_START : d > TERM_END ? TERM_END : d;
}

export const postingLabel = (date: string) =>
  new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
