// What a rule is, and the objects and fields it can use.
import { schema } from "mission-flow"

export const RULE = "automation__rule"

/** The most rules there can be, which is the most one search returns. */
export const MOST_RULES = 200

export interface Condition { field: string; op: string; value: string }
export interface Setting { field: string; value: string }

export interface Rule {
  name: string
  active: boolean
  object: string
  trigger: string
  conditions: Condition[]
  action: string
  target: string
  values: Setting[]
  emailTo: string
  emailSubject: string
  emailBody: string
}

export interface Field {
  apiName: string
  label: string
  type: string
  required: boolean
  editable: boolean
  referenceTo?: string
  picklistValues?: { value: string; label: string; active?: boolean }[]
}
export interface ObjectInfo { apiName: string; label: string; labelPlural: string; nameField: string; fields: Field[] }
export interface Access { object: string; label: string; create: boolean; edit: boolean }

const text = (value: unknown) => (value == null ? "" : String(value))

/** A rule from its saved record, with nothing left undefined. */
export function toRule(data: any): Rule {
  return {
    name: text(data.name), active: data.active === true, object: text(data.object), trigger: text(data.trigger),
    conditions: (data.conditions ?? []).map((c: any) => ({ field: text(c.field), op: text(c.op), value: text(c.value) })),
    action: text(data.action), target: text(data.target),
    values: (data.values ?? []).map((v: any) => ({ field: text(v.field), value: text(v.value) })),
    emailTo: text(data.emailTo), emailSubject: text(data.emailSubject), emailBody: text(data.emailBody),
  }
}

/** The objects an administrator lets this plugin use, without its own. */
export const usable = (): Access[] => schema.access().filter((a: Access) => a.object !== RULE)

// Each run of the plugin starts fresh, so this never goes stale.
const known: Record<string, ObjectInfo | null> = {}

/** An object and its fields, or null if this plugin can't read it. */
export function describe(object: string): ObjectInfo | null {
  if (!(object in known)) {
    known[object] = object && usable().some((a) => a.object === object) ? schema.get(object) : null
  }
  return known[object]
}

export const fieldOf = (info: ObjectInfo | null, name: string) => info?.fields.find((f) => f.apiName === name)

// Worked out by MissionFlow, or a list of rows: a change can't be told from
// these, and a rule can't set them.
const unusable = ["formula", "rollup", "autoNumber", "repeat"]

export const testable = (info: ObjectInfo) => info.fields.filter((f) => !unusable.includes(f.type))
export const settable = (info: ObjectInfo) => info.fields.filter((f) => f.editable && !unusable.includes(f.type))
export const lookups = (info: ObjectInfo) => info.fields.filter((f) => f.type === "reference" && f.referenceTo)
export const emails = (info: ObjectInfo) => info.fields.filter((f) => f.type === "email")

export const isNumber = (f: Field) => ["number", "currency", "percent"].includes(f.type)
export const isDate = (f: Field) => ["date", "datetime"].includes(f.type)
