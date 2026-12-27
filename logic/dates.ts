/** The date n days after from, as YYYY-MM-DD. */
export function addDays(from: Date, n: number): string {
  return new Date(from.getTime() + n * 86_400_000).toISOString().slice(0, 10)
}

/** A date as a rule writes it: 2027-03-31, today, in 5 days or 5 days ago.
 *  Keeps the time of a date that has one. Null when it isn't a date. */
export function readDate(written: string): string | null {
  const said = written.trim().toLowerCase()
  if (said === "today") return addDays(new Date(), 0)
  const away = /^(?:in (\d{1,4}) days?|(\d{1,4}) days? ago)$/.exec(said)
  if (away) return addDays(new Date(), away[1] ? Number(away[1]) : -Number(away[2]))
  return /^\d{4}-\d{2}-\d{2}([t ].*)?$/.test(said) && !isNaN(Date.parse(said.slice(0, 10))) ? written.trim() : null
}
