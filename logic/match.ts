// Whether a rule applies to a change.
import { readDate } from "./dates"
import { type Condition, type Field, type ObjectInfo, type Rule, fieldOf, isDate, isNumber } from "./rule"

/** What each test is called on the screen. */
export const tests: Record<string, string> = {
  is: "is", isNot: "is not", contains: "contains", more: "is more than", less: "is less than",
  after: "is after", before: "is before", blank: "is blank", notBlank: "is not blank",
}

/** The tests that suit a field. */
export function testsFor(field: Field): string[] {
  if (field.type === "checkbox") return ["is"]
  if (field.type === "reference") return ["notBlank", "blank"]
  if (field.type === "picklist") return ["is", "isNot", "blank", "notBlank"]
  if (field.type === "multipicklist") return ["contains", "blank", "notBlank"]
  if (isNumber(field)) return ["is", "isNot", "more", "less", "blank", "notBlank"]
  if (isDate(field)) return ["is", "before", "after", "blank", "notBlank"]
  return ["is", "isNot", "contains", "blank", "notBlank"]
}

export const needsValue = (op: string) => op !== "blank" && op !== "notBlank"

const isBlank = (value: any) => value == null || value === "" || (Array.isArray(value) && !value.length)

function holds(condition: Condition, field: Field, value: any): boolean {
  const { op, value: wanted } = condition
  if (field.type === "checkbox") return (value === true) === (wanted === "true")
  if (op === "blank") return isBlank(value)
  if (op === "notBlank") return !isBlank(value)
  // A blank is different from any value, and not more, less or like one.
  if (isBlank(value)) return op === "isNot"
  if (Array.isArray(value)) return value.includes(wanted)
  if (isNumber(field)) {
    const [has, than] = [Number(value), Number(wanted)]
    return op === "is" ? has === than : op === "isNot" ? has !== than : op === "more" ? has > than : has < than
  }
  if (isDate(field)) {
    const [has, than] = [String(value).slice(0, 10), (readDate(wanted) ?? "").slice(0, 10)]
    return op === "is" ? has === than : op === "before" ? has < than : has > than
  }
  const [has, than] = [String(value).toLowerCase(), wanted.toLowerCase()]
  return op === "is" ? has === than : op === "isNot" ? has !== than : has.includes(than)
}

/** Whether data passes every condition. A field that is gone, or that this
 *  plugin can no longer see, throws: guessing could email the wrong people. */
export function passes(rule: Rule, info: ObjectInfo, data: any): boolean {
  return rule.conditions.every((condition) => {
    const field = fieldOf(info, condition.field)
    if (!field) throw new Error(`${info.label} has no field "${condition.field}" that this plugin can see`)
    return holds(condition, field, data[condition.field])
  })
}

/** Whether a rule should run for a change. A change to a record runs it only
 *  if the record didn't pass its conditions before, so that editing a record
 *  again doesn't, say, thank someone twice. */
export function applies(rule: Rule, info: ObjectInfo, event: any): boolean {
  if (event.type === "created") return rule.trigger !== "changed" && passes(rule, info, event.data)
  if (event.type !== "updated" || rule.trigger === "created") return false
  if (!passes(rule, info, event.data)) return false
  return !rule.conditions.length || !passes(rule, info, { ...event.data, ...event.prior })
}
