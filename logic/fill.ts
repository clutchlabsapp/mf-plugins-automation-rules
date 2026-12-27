// Fills in details from the record that set a rule off: {{firstName}} is one
// of its own fields, and {{person.firstName}} a field of a record it links to.
import { records } from "mission-flow"
import { readDate } from "./dates"
import { type Field, type ObjectInfo, type Setting, describe, fieldOf, isDate, isNumber } from "./rule"

const DETAIL = /\{\{\s*([^{}]*?)\s*\}\}/g
const ONE_DETAIL = /^\s*\{\{\s*([^{}]*?)\s*\}\}\s*$/

/** The details a text asks for, such as person.firstName. */
export const detailsIn = (text: string): string[] => [...text.matchAll(DETAIL)].map((found) => found[1])

/** The one detail a text is, or null if it is anything more or less. */
export const onlyDetail = (text: string): string | null => ONE_DETAIL.exec(text)?.[1] ?? null

/** The field a detail names, or why there is none. */
export function findDetail(info: ObjectInfo, detail: string): { field: Field } | { problem: string } {
  const [first, second, ...more] = detail.split(".")
  const field = fieldOf(info, first)
  if (!field) return { problem: `${info.label} has no field for {{${detail}}}` }
  if (second === undefined) return { field }
  const linked = field.referenceTo ? describe(field.referenceTo) : null
  if (more.length || !field.referenceTo) return { problem: `{{${detail}}} isn't a field of a record that ${info.label} links to` }
  if (!linked) return { problem: `This plugin has no access to read the ${field.label} in {{${detail}}}` }
  const inner = fieldOf(linked, second)
  return inner ? { field: inner } : { problem: `${linked.label} has no field for {{${detail}}}` }
}

/** A record with its object, to take details from. */
export interface Source { info: ObjectInfo; record: any }

/** Finds linked records, each read once. */
export function linker(source: Source) {
  const read: Record<string, Source | null> = {}
  return (lookup: string): Source | null => {
    if (!(lookup in read)) {
      const field = fieldOf(source.info, lookup)
      const id = source.record.data[lookup]
      const info = field?.referenceTo ? describe(field.referenceTo) : null
      read[lookup] = id && info ? { info, record: records.get(info.apiName, id) } : null
    }
    return read[lookup]
  }
}
export type Linked = ReturnType<typeof linker>

const commas = (n: number, places: number) => {
  const [whole, part] = Math.abs(n).toFixed(places).split(".")
  return (n < 0 ? "-" : "") + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (part ? `.${part}` : "")
}

/** A value as a person would read it. */
function shown(source: Source, field: Field): string {
  const value = source.record.data[field.apiName]
  const label = (v: any) => field.picklistValues?.find((p) => p.value === v)?.label ?? String(v)
  if (field.type === "checkbox") return value === true ? "Yes" : "No"
  if (value == null) return ""
  if (field.type === "reference") return source.record.references?.[field.apiName]?.label ?? ""
  if (field.type === "currency") return commas(value, Number.isInteger(value) ? 0 : 2)
  if (field.type === "multipicklist") return value.map(label).join(", ")
  if (field.type === "repeat") return ""
  return label(value)
}

/** The record and field that a detail names, or null if a link is blank. */
export function locate(source: Source, linked: Linked, detail: string): { source: Source; field: Field } | null {
  const found = findDetail(source.info, detail)
  if ("problem" in found) throw new Error(found.problem)
  const holder = detail.includes(".") ? linked(detail.split(".")[0]) : source
  return holder && { source: holder, field: found.field }
}

/** A text with its details filled in, as a person would read them. */
export const fill = (text: string, source: Source, linked: Linked): string =>
  text.replace(DETAIL, (_, detail) => {
    const at = locate(source, linked, detail)
    return at ? shown(at.source, at.field) : ""
  })

/** The values to save for a rule's settings. One that comes out blank is
 *  left out, so a rule never wipes a value that someone entered. */
export function valuesFor(settings: Setting[], target: ObjectInfo, source: Source, linked: Linked): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  for (const { field: name, value } of settings) {
    const field = fieldOf(target, name)
    if (!field) throw new Error(`${target.label} has no field "${name}" that this plugin can set`)
    const ready = valueFor(field, value, source, linked)
    if (ready != null && ready !== "") data[name] = ready
  }
  return data
}

function valueFor(field: Field, value: string, source: Source, linked: Linked): unknown {
  const detail = onlyDetail(value)
  if (field.type === "reference") {
    if (detail === "id") return source.record.id
    return detail ? source.record.data[detail] : null
  }
  if (field.type === "checkbox") return value === "" ? null : value === "true"
  if (isNumber(field) || isDate(field)) {
    // A number or date copied from the record goes over as it is.
    const at = detail ? locate(source, linked, detail) : null
    const raw = detail ? at?.source.record.data[at.field.apiName] : fill(value, source, linked).trim()
    if (raw == null || raw === "") return null
    if (isNumber(field)) return raw
    const day = readDate(String(raw))
    if (!day) throw new Error(`"${raw}" isn't a date for ${field.label}`)
    return field.type === "date" ? day.slice(0, 10) : day
  }
  return fill(value, source, linked)
}
