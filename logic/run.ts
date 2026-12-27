// Runs the rules that a change sets off, and keeps how each one went.
import { email, records, store } from "mission-flow"
import { type Source, fill, linker, locate, onlyDetail, valuesFor } from "./fill"
import { applies } from "./match"
import { type Rule, MOST_RULES, RULE, describe, toRule } from "./rule"

/** How a rule's latest run went. */
export interface Outcome { at: string; ok: boolean; message: string }

/** Where the outcomes are kept, by the rule's id. */
export const OUTCOMES = "outcomes"

export function runRules(event: any) {
  if (event.object === RULE || event.type === "deleted") return
  const rules = records.find(RULE, { filters: [{ field: "object", op: "eq", value: event.object }], sortField: "name", pageSize: MOST_RULES })
    .records.map((r: any) => ({ id: r.id, rule: toRule(r.data) })).filter(({ rule }: { rule: Rule }) => rule.active)
  const outcomes: Record<string, Outcome> = {}
  for (const { id, rule } of rules) {
    // One rule's failure mustn't stop the others.
    try {
      const info = describe(rule.object)
      if (!info) continue
      if (!applies(rule, info, event)) continue
      const source = { info, record: records.get(rule.object, event.recordId) }
      const message = act(rule, source)
      outcomes[id] = { at: now(), ok: true, message }
      console.log(`"${rule.name}" ran for ${info.label} ${event.recordId}: ${message}`)
    } catch (e: any) {
      const message = String(e?.message ?? e)
      outcomes[id] = { at: now(), ok: false, message }
      console.error(`"${rule.name}" failed for ${event.object} ${event.recordId}: ${message}`)
    }
  }
  keep(outcomes)
}

const now = () => new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC"

function keep(outcomes: Record<string, Outcome>) {
  if (!Object.keys(outcomes).length) return
  // The newest are at the end, so what is dropped is what ran longest ago.
  const { ...all } = store.get(OUTCOMES) ?? {}
  for (const [id, outcome] of Object.entries(outcomes)) {
    delete all[id]
    all[id] = { ...outcome, message: outcome.message.slice(0, 200) }
  }
  store.set(OUTCOMES, Object.fromEntries(Object.entries(all).slice(-MOST_RULES)))
}

/** Does what the rule says, and says what it did. */
function act(rule: Rule, source: Source): string {
  const linked = linker(source)
  if (rule.action === "email") return send(rule, source, linked)
  if (rule.action === "update") {
    const data = valuesFor(rule.values, source.info, source, linked)
    if (!Object.keys(data).length) return "nothing to change, because every value came out blank"
    records.update(rule.object, source.record.id, data)
    return `updated the ${source.info.label}`
  }
  const target = describe(rule.target)
  if (!target) throw new Error("This plugin can no longer read the object it creates records in")
  records.create(rule.target, valuesFor(rule.values, target, source, linked))
  return `created: ${target.label}`
}

function send(rule: Rule, source: Source, linked: ReturnType<typeof linker>): string {
  const detail = onlyDetail(rule.emailTo)
  let to = rule.emailTo.trim()
  if (detail) {
    const at = locate(source, linked, detail)
    to = at?.source.record.data[at.field.apiName] ?? ""
    if (!to) return "no email sent, because there is no address"
    if (at?.source.record.data.doNotContact === true) return "no email sent, because the person is marked Do not contact"
  }
  email.send({
    to, subject: fill(rule.emailSubject, source, linked).replace(/\s+/g, " ").trim(), body: fill(rule.emailBody, source, linked),
    object: source.info.apiName, recordId: source.record.id,
  })
  return "queued an email"
}
