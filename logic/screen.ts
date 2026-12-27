// The "Automation rules" screen: the list of rules, and a form to write one.
import { records, store } from "mission-flow"
import { problemsWith } from "./check"
import { needsValue, tests, testsFor } from "./match"
import { type Outcome, OUTCOMES } from "./run"
import {
  type Field, type ObjectInfo, type Rule, MOST_RULES, RULE, describe, emails, fieldOf, isDate, isNumber, lookups, settable, testable,
  toRule, usable,
} from "./rule"

interface State {
  draft: Rule | null // the rule in the form, or null to show the list
  id: string | null // the saved rule being edited
  other: boolean // whether the email goes to an address someone types
  removing: string | null // the rule waiting for a yes before it is removed
  problems: string[]
}
type Values = Record<string, unknown>
interface Event { name?: string; values: Values }

const start: State = { draft: null, id: null, other: false, removing: null, problems: [] }
const blankRule: Rule = {
  name: "", active: true, object: "", trigger: "created", conditions: [], action: "create", target: "", values: [],
  emailTo: "", emailSubject: "", emailBody: "",
}

const triggers: Record<string, string> = { created: "is added", changed: "is changed", saved: "is added or changed" }
const actions: Record<string, string> = { create: "Create a record", update: "Update the record", email: "Send an email" }

// ---------- pieces ----------

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }))
const choose = (label: string) => ({ value: "", label })
const text = (value: string, tone?: string) => ({ type: "text", text: value, ...(tone ? { tone } : {}) })
const select = (name: string, label: string, value: string, list: { value: string; label: string }[]) =>
  ({ type: "select", name, label, value, options: list, onChange: "change" })
const input = (name: string, label: string, value: string, inputType = "text") => ({ type: "input", name, label, value, inputType })
const button = (label: string, onClick: string, tone?: string) => ({ type: "button", label, onClick, ...(tone ? { tone } : {}) })
const problemList = (problems: string[]) => problems.map((problem) => ({ type: "alert", tone: "danger", text: problem }))

const picks = (field: Field) => (field.picklistValues ?? []).filter((p) => p.active !== false).map(({ value, label }) => ({ value, label }))
const yesNo = [{ value: "true", label: "Yes" }, { value: "false", label: "No" }]

// A handler gets no more than its name, so a button's says which rule or row
// it is for. An id has no hyphens there, because a handler's name can't.
const short = (id: string) => id.replace(/-/g, "")
const long = (id: string) => id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5")

// ---------- the list ----------

function list(state: State) {
  const found = records.find(RULE, { sortField: "name", pageSize: MOST_RULES }).records
  const outcomes: Record<string, Outcome> = store.getShared(OUTCOMES) ?? {}
  const none = !usable().length
  return [
    text("When a record is added or changed, a rule can create a record, update it or send an email. Rules run a few seconds later.", "muted"),
    ...problemList(state.problems),
    ...(none
      ? [{ type: "alert", tone: "warning", text: "This plugin can't use any objects yet. In Setup › Plugins, click Access on its row and select the ones your rules need." }]
      : [button("New rule", "add", "primary")]),
    ...(found.length || none ? [] : [text("There are no rules yet.")]),
    ...found.map((r: any) => ruleCard(r.id, toRule(r.data), outcomes[r.id], state.removing === r.id)),
  ]
}

function ruleCard(id: string, rule: Rule, last: Outcome | undefined, removing: boolean) {
  return {
    type: "card", title: rule.name,
    children: [
      text(summary(rule)),
      text(`${rule.active ? "On" : "Off"}. ${last ? `Last run ${last.at}: ${last.message}` : "Hasn't run yet"}.`, last?.ok === false ? "danger" : "muted"),
      removing
        ? { type: "row", children: [text("Remove this rule?"), button("Yes, remove it", `remove_${short(id)}`, "danger"), button("Keep it", "back")] }
        : {
            type: "row",
            children: [
              button("Edit", `edit_${short(id)}`), button(rule.active ? "Turn off" : "Turn on", `toggle_${short(id)}`),
              button("Remove", `ask_${short(id)}`),
            ],
          },
    ],
  }
}

const an = (label: string) => `${/^[aeiou]/i.test(label) ? "an" : "a"} ${label}`

/** A rule in a sentence. */
function summary(rule: Rule): string {
  const info = describe(rule.object)
  const named = (object: string) => describe(object)?.label ?? object
  const conditions = rule.conditions.map(({ field: name, op, value }) => {
    const field = fieldOf(info, name)
    const shown = field?.type === "checkbox" ? (value === "true" ? "Yes" : "No") : (field && picks(field).find((p) => p.value === value)?.label) ?? value
    return `${field?.label ?? name} ${tests[op] ?? op}${needsValue(op) ? ` ${shown}` : ""}`
  })
  const then = rule.action === "create" ? `create ${an(named(rule.target) || "record")}`
    : rule.action === "update" ? `update the ${named(rule.object)}` : "send an email"
  return `When ${an(named(rule.object))} ${triggers[rule.trigger]}${conditions.length ? ` and ${conditions.join(" and ")}` : ""}, ${then}.`
}

// ---------- the form ----------

function form(state: State, draft: Rule) {
  const info = describe(draft.object)
  const objects = usable().map((a) => ({ value: a.object, label: a.label }))
  return [
    { type: "heading", level: 2, text: state.id ? "Edit rule" : "New rule" },
    ...problemList(state.problems),
    input("name", "Rule name", draft.name),
    {
      type: "card", title: "When",
      children: [{
        type: "row",
        children: [
          select("object", "A record in", draft.object, [choose("Choose an object"), ...objects]),
          select("trigger", "Happens", draft.trigger, options(triggers)),
        ],
      }],
    },
    ...(info ? [conditionsCard(draft, info), actionCard(state, draft, info)] : []),
    input("active", "Turn this rule on", draft.active as any, "checkbox"),
    { type: "row", children: [button("Save rule", "save", "primary"), button("Cancel", "back")] },
  ]
}

function conditionsCard(draft: Rule, info: ObjectInfo) {
  const fields = testable(info).map((f) => ({ value: f.apiName, label: f.label }))
  return {
    type: "card", title: "Only if",
    children: [
      text(draft.trigger === "created" || !draft.conditions.length
        ? "Leave this empty to run the rule every time."
        : "A change runs the rule when it makes all of these true, and not again while they stay true.", "muted"),
      ...draft.conditions.map((condition, i) => {
        const field = fieldOf(info, condition.field)
        return {
          type: "row",
          children: [
            select(`c${i}_field`, `Condition ${i + 1}`, condition.field, [choose("Choose a field"), ...fields]),
            ...(field ? [select(`c${i}_op`, `Test ${i + 1}`, condition.op, testsFor(field).map((op) => ({ value: op, label: tests[op] })))] : []),
            ...(field && needsValue(condition.op) ? [control(`c${i}_value`, `Value ${i + 1}`, condition.value, field)] : []),
            button(`Remove condition ${i + 1}`, `dropCondition_${i}`),
          ],
        }
      }),
      button("Add a condition", "addCondition"),
    ],
  }
}

/** A box or list that suits a field. */
function control(name: string, label: string, value: string, field: Field) {
  if (field.type === "checkbox") return select(name, label, value, [choose("Choose"), ...yesNo])
  if (field.type === "picklist" || field.type === "multipicklist") return select(name, label, value, [choose("Choose"), ...picks(field)])
  return input(name, label, value, field.type === "textarea" ? "textarea" : "text")
}

function actionCard(state: State, draft: Rule, info: ObjectInfo) {
  return {
    type: "card", title: "Then",
    children: [
      select("action", "Do this", draft.action, options(actions)),
      ...(draft.action === "email" ? emailPieces(state, draft, info) : valuePieces(draft, info)),
      ...details(info),
    ],
  }
}

function valuePieces(draft: Rule, info: ObjectInfo) {
  const target = draft.action === "update" ? info : describe(draft.target)
  const targets = usable().filter((a) => a.create).map((a) => ({ value: a.object, label: a.label }))
  const unset = target ? settable(target).filter((f) => !draft.values.some((v) => v.field === f.apiName)) : []
  return [
    ...(draft.action === "create" ? [select("target", "Create a record in", draft.target, [choose("Choose an object"), ...targets])] : []),
    ...(target ? draft.values.map(({ field: name, value }, i) => {
      const field = fieldOf(target, name)
      const required = draft.action === "create" && field?.required
      return {
        type: "row",
        children: [
          field ? setting(`v_${name}`, value, field, info) : text(`${name} is no longer a field of ${target.label}`, "danger"),
          ...(required ? [] : [button(`Don't set ${field?.label ?? name}`, `dropValue_${i}`)]),
        ],
      }
    }) : []),
    ...(unset.length ? [select("addValue", "Set another field", "", [choose("Choose a field"), ...unset.map((f) => ({ value: f.apiName, label: f.label }))])] : []),
  ]
}

/** A box or list for a value to save. A lookup can only be the record that
 *  set off the rule, or one it links to. */
function setting(name: string, value: string, field: Field, info: ObjectInfo) {
  if (field.type === "reference") {
    const from = [
      ...(field.referenceTo === info.apiName ? [{ value: "{{id}}", label: `This ${info.label}` }] : []),
      ...lookups(info).filter((f) => f.referenceTo === field.referenceTo).map((f) => ({ value: `{{${f.apiName}}}`, label: `The ${info.label}'s ${f.label}` })),
    ]
    return select(name, field.label, value, [choose(from.length ? "Choose a record" : "Nothing here links to one"), ...from])
  }
  const hint = isDate(field) ? ' (a date, "today" or "in 5 days")' : isNumber(field) ? " (a number)" : ""
  return control(name, field.label + hint, value, field)
}

const OTHER = "other"

function emailPieces(state: State, draft: Rule, info: ObjectInfo) {
  const to = [
    ...emails(info).map((f) => ({ value: `{{${f.apiName}}}`, label: `The ${info.label}'s ${f.label}` })),
    ...lookups(info).flatMap((link) => {
      const linked = describe(link.referenceTo!)
      return linked ? emails(linked).map((f) => ({ value: `{{${link.apiName}.${f.apiName}}}`, label: `The ${link.label}'s ${f.label}` })) : []
    }),
  ]
  return [
    select("emailTo", "Send to", state.other ? OTHER : draft.emailTo, [choose("Choose who gets it"), ...to, { value: OTHER, label: "An address I enter" }]),
    ...(state.other ? [input("emailAddress", "Email address", draft.emailTo, "email")] : []),
    input("emailSubject", "Subject", draft.emailSubject),
    input("emailBody", "Message", draft.emailBody, "textarea"),
    text("People marked Do not contact are skipped, unless you enter their address here.", "muted"),
  ]
}

/** The details a person can put in a text. */
function details(info: ObjectInfo) {
  const named = (fields: Field[], before = "") =>
    fields.filter((f) => f.type !== "repeat").map((f) => `${f.label}: {{${before}${f.apiName}}}`).join(", ")
  return [
    text(`To use a detail from the ${info.label}, type its code. ${named(info.fields)}`, "muted"),
    ...lookups(info).flatMap((link) => {
      const linked = describe(link.referenceTo!)
      return linked ? [text(`From its ${link.label}: ${named(linked.fields, `${link.apiName}.`)}`, "muted")] : []
    }),
  ]
}

// ---------- what the controls do ----------

const requiredValues = (object: string) => {
  const target = describe(object)
  return target ? settable(target).filter((f) => f.required).map((f) => ({ field: f.apiName, value: "" })) : []
}

/** The form as it is on screen. Choosing something else clears what no
 *  longer goes with it. */
function read(state: State, values: Values): State {
  if (!state.draft) return state
  const was = state.draft
  const get = (name: string, before: string) => (name in values && values[name] != null ? String(values[name]) : before)
  const draft: Rule = {
    ...was, name: get("name", was.name), active: values.active === undefined ? was.active : values.active === true,
    object: get("object", was.object), trigger: get("trigger", was.trigger),
  }
  if (draft.object !== was.object) {
    return { ...state, other: false, draft: { ...draft, conditions: [], values: was.action === "create" ? was.values.map((v) => ({ ...v, value: "" })) : [], emailTo: "" } }
  }
  const info = describe(draft.object)
  draft.conditions = was.conditions.map((c, i) => {
    const field = get(`c${i}_field`, c.field)
    const known = fieldOf(info, field)
    if (field !== c.field) return { field, op: known ? testsFor(known)[0] : "", value: "" }
    return { field, op: get(`c${i}_op`, c.op), value: get(`c${i}_value`, c.value) }
  })
  draft.action = get("action", was.action)
  if (draft.action !== was.action) return { ...state, draft: { ...draft, target: "", values: [] } }
  if (draft.action === "create") {
    draft.target = get("target", was.target)
    if (draft.target !== was.target) return { ...state, draft: { ...draft, values: requiredValues(draft.target) } }
  }
  draft.values = was.values.map((v) => ({ field: v.field, value: get(`v_${v.field}`, v.value) }))
  if (draft.action !== "email") return { ...state, draft }

  const to = get("emailTo", state.other ? OTHER : was.emailTo)
  const other = to === OTHER
  draft.emailTo = !other ? to : state.other ? get("emailAddress", was.emailTo) : ""
  draft.emailSubject = get("emailSubject", was.emailSubject)
  draft.emailBody = get("emailBody", was.emailBody)
  return { ...state, other, draft }
}

const why = (e: any) => [String(e?.message ?? e)]

/** The form's handlers: each starts from what is on screen. */
const onForm = (change: (state: State, draft: Rule, arg: string, event: Event) => State) =>
  (saved: State | null, event: Event, arg: string): State => {
    const state = read({ ...(saved ?? start), problems: [] }, event.values ?? {})
    return state.draft ? change(state, state.draft, arg, event) : start
  }

const handlers: Record<string, (state: State | null, event: Event, arg: string) => State> = {
  back: () => start,
  add: () => ({ ...start, draft: blankRule }),
  edit(_, __, id) {
    const draft = toRule(records.get(RULE, id).data)
    return { ...start, id, draft, other: draft.action === "email" && draft.emailTo !== "" && !draft.emailTo.includes("{{") }
  },
  toggle(_, __, id) {
    const rule = toRule(records.get(RULE, id).data)
    try {
      records.update(RULE, id, { active: !rule.active })
      return start
    } catch (e) {
      return { ...start, problems: [`${rule.name} wasn't turned on.`, ...why(e)] }
    }
  },
  ask: (_, __, id) => ({ ...start, removing: id }),
  remove(_, __, id) {
    records.delete(RULE, id)
    return start
  },
  change: onForm((state, draft, _, event) => {
    const added = event.name === "addValue" ? String(event.values.addValue ?? "") : ""
    return added ? { ...state, draft: { ...draft, values: [...draft.values, { field: added, value: "" }] } } : state
  }),
  addCondition: onForm((state, draft) => ({ ...state, draft: { ...draft, conditions: [...draft.conditions, { field: "", op: "", value: "" }] } })),
  dropCondition: onForm((state, draft, i) => ({ ...state, draft: { ...draft, conditions: draft.conditions.filter((_, n) => n !== Number(i)) } })),
  dropValue: onForm((state, draft, i) => ({ ...state, draft: { ...draft, values: draft.values.filter((_, n) => n !== Number(i)) } })),
  save: onForm((state, draft) => {
    const problems = [...(draft.name.trim() ? [] : ["Enter a name for the rule"]), ...(draft.object ? [] : ["Choose an object"])]
    if (!problems.length) problems.push(...problemsWith(draft).map((p) => p.message))
    if (problems.length) return { ...state, problems }
    try {
      // Unfinished rows of a rule that is off can't be saved, so they go.
      const data = { ...draft, conditions: draft.conditions.filter((c) => c.field && c.op) }
      if (state.id) records.update(RULE, state.id, data)
      else records.create(RULE, data)
      return start
    } catch (e) {
      return { ...state, problems: why(e) }
    }
  }),
}

const render = (state: State | null) => (state?.draft ? form(state, state.draft) : list(state ?? start))

/** edit_0123… is the edit handler with that rule's id. */
export const rules = new Proxy({ render } as Record<string, unknown>, {
  get(own, name) {
    if (typeof name !== "string" || name in own) return own[name as string]
    const [verb, arg = ""] = name.split("_")
    const handler = Object.hasOwn(handlers, verb) ? handlers[verb] : undefined
    return handler && ((state: State | null, event: Event) => handler(state, event, arg.length === 32 ? long(arg) : arg))
  },
})
