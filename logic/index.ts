// Automation Rules: when a record is added or changed, create a record,
// update it or send an email.
import { ValidationError } from "mission-flow"
import { type Problem, full, problemsWith } from "./check"
import { toRule } from "./rule"
import { runRules } from "./run"
import { rules } from "./screen"

// Runs before each rule is saved, from its screen or anywhere else.
export function beforeSave(record: { data: any; isNew: boolean }) {
  const problems: Problem[] = problemsWith(toRule(record.data))
  if (record.isNew && full()) problems.push({ message: "There can be at most 200 rules. Remove one first" })
  if (problems.length) throw new ValidationError(problems)
}

// Runs a few seconds after any record this plugin can read changes. MissionFlow
// leaves out changes the plugin made itself, so rules can't set each other off.
export const onEvent = runRules

export const screens = { rules }
