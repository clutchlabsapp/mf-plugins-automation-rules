// Finds what would stop a rule from working, before it is turned on.
import { records } from "mission-flow"
import { readDate } from "./dates"
import { detailsIn, findDetail, onlyDetail } from "./fill"
import { needsValue, testsFor } from "./match"
import {
  type Field, type ObjectInfo, type Rule, MOST_RULES, RULE, describe, fieldOf, isDate, isNumber, settable, testable, usable,
} from "./rule"

export interface Problem { field?: string; message: string }

const isAddress = (text: string) => /^[^\s@{}]+@[^\s@{}]+\.[^\s@{}]+$/.test(text.trim())

/** Whether another rule would be more than this plugin can list. */
export const full = () => records.find(RULE, { pageSize: 1 }).total >= MOST_RULES

/** What is wrong with a rule. One that is off may be unfinished, so that it
 *  can be saved for later, or turned off when what it needs has gone. */
export function problemsWith(rule: Rule): Problem[] {
  if (!rule.active) return []
  const info = describe(rule.object)
  if (!info) {
    return [{ field: "object", message: "This plugin can't read the rule's object. Select Read for it under Access, in Setup › Plugins" }]
  }
  return [...conditionProblems(rule, info), ...actionProblems(rule, info)]
}

function conditionProblems(rule: Rule, info: ObjectInfo): Problem[] {
  return rule.conditions.flatMap(({ field: name, op, value }) => {
    const wrong = (message: string) => [{ field: "conditions", message }]
    const field = testable(info).find((f) => f.apiName === name)
    if (!field) return wrong(name ? `A rule can't test "${name}" on ${info.label}` : "Choose a field for each condition, or remove it")
    if (!testsFor(field).includes(op)) return wrong(`Choose a test for ${field.label}`)
    if (!needsValue(op)) return []
    if (value === "") return wrong(`Enter what to compare ${field.label} with`)
    return plainProblem(field, value).map((message) => ({ field: "conditions", message }))
  })
}

/** Why a typed number or date won't do. */
function plainProblem(field: Field, value: string): string[] {
  if (isNumber(field) && !isFinite(Number(value))) return [`${field.label} needs a number, such as 500`]
  if (isDate(field) && !readDate(value)) return [`${field.label} needs a date, such as 2027-03-31, today or "in 5 days"`]
  return []
}

function actionProblems(rule: Rule, info: ObjectInfo): Problem[] {
  if (rule.action === "email") return emailProblems(rule, info)
  if (rule.action === "update") {
    if (!usable().some((a) => a.object === rule.object && a.edit)) {
      return [{ field: "action", message: `This plugin can't change ${info.labelPlural}. Select Change for it under Access, in Setup › Plugins` }]
    }
    if (!rule.values.length) return [{ field: "values", message: "Choose a field to set" }]
    return rule.values.flatMap((v) => settingProblems(v.field, v.value, info, info))
  }
  if (rule.action !== "create") return [{ field: "action", message: "Choose what the rule does" }]

  const target = describe(rule.target)
  if (!target) return [{ field: "target", message: "Choose what kind of record to create" }]
  if (!usable().some((a) => a.object === rule.target && a.create)) {
    return [{ field: "target", message: `This plugin can't create ${target.labelPlural}. Select Change for it under Access, in Setup › Plugins` }]
  }
  const missing = settable(target).filter((f) => f.required && !rule.values.some((v) => v.field === f.apiName))
  return [
    ...missing.map((f) => ({ field: "values", message: `Choose a value for ${f.label}` })),
    ...rule.values.flatMap((v) => settingProblems(v.field, v.value, target, info)),
  ]
}

function settingProblems(name: string, value: string, target: ObjectInfo, info: ObjectInfo): Problem[] {
  const wrong = (message: string) => [{ field: "values", message }]
  const field = settable(target).find((f) => f.apiName === name)
  if (!field) return wrong(`A rule can't set "${name}" on ${target.label}`)
  if (value.trim() === "") return wrong(`Choose a value for ${field.label}`)
  if (field.type === "reference") {
    const detail = onlyDetail(value)
    const from = detail === "id" ? info.apiName : fieldOf(info, detail ?? "")?.referenceTo
    return from === field.referenceTo ? [] : wrong(`Choose a record for ${field.label}`)
  }
  const found = detailProblems(value, info)
  if (found.length) return found.map((message) => ({ field: "values", message }))
  return detailsIn(value).length ? [] : plainProblem(field, value).map((message) => ({ field: "values", message }))
}

const detailProblems = (text: string, info: ObjectInfo): string[] =>
  detailsIn(text).map((detail) => findDetail(info, detail)).flatMap((found) => ("problem" in found ? [found.problem] : []))

function emailProblems(rule: Rule, info: ObjectInfo): Problem[] {
  const problems: Problem[] = []
  const detail = onlyDetail(rule.emailTo)
  if (detail) {
    const found = findDetail(info, detail)
    if ("problem" in found) problems.push({ field: "emailTo", message: found.problem })
    else if (found.field.type !== "email") problems.push({ field: "emailTo", message: `${found.field.label} isn't an email address` })
  } else if (!isAddress(rule.emailTo)) {
    problems.push({ field: "emailTo", message: "Choose who gets the email, or enter one address" })
  }
  if (!rule.emailSubject.trim()) problems.push({ field: "emailSubject", message: "Enter a subject for the email" })
  if (!rule.emailBody.trim()) problems.push({ field: "emailBody", message: "Enter the email's message" })
  for (const field of ["emailSubject", "emailBody"] as const) {
    problems.push(...detailProblems(rule[field], info).map((message) => ({ field, message })))
  }
  return problems
}
