# Automation Rules: a MissionFlow plugin

When a record is added or changed, a rule can create a record, update that
record or send an email. For example: when a gift over $500 arrives, create a
task to thank the donor. Rules work on any object an administrator chooses,
custom ones included.

This branch was started from the [Grant Tracking](https://github.com/clutchlabsapp/mf-plugins-grants)
sample. A repository can hold only one plugin, so don't merge it into that
plugin's `main`, or tag a release from it there.

## Setting it up

1. In **Setup › Plugins**, turn the plugin on.
2. Click **Access** on its row. Select **Read** for each object that sets off a
   rule or that a rule takes details from, and **Change** for each object that
   rules create or update records in. Click **Save**.
3. To send email, add an account in **Setup › Email**. Rules send from the first
   one.
4. Open **Automation rules** in the menu, and click **New rule**.

It needs a MissionFlow that has **Access** on a plugin's row, and `"*"` in a
plugin's `events`.

## How rules work

- A rule runs a few seconds after the change, not during the save.
- All of a rule's conditions must be true. A **change** runs a rule only when it
  makes them true, so editing the record again doesn't run it twice. With no
  conditions, every change runs it.
- A detail in double braces is filled in from the record: `{{firstName}}`, or
  `{{person.firstName}}` for a record it links to. The form lists them.
- A date can be `2027-03-31`, `today`, `in 5 days` or a detail such as
  `{{transactionDate}}`. "Today" is the date in UTC.
- A value that comes out blank is left alone, so a rule never erases anything.
- Emails skip people marked **Do not contact**, unless the rule names a fixed
  address.
- If a rule fails, the others still run. Its card says why, and so does the
  plugin's **Log**. MissionFlow doesn't try it again.

## Limits

- **The plugin owns the records it creates.** MissionFlow doesn't let a plugin
  give a record to someone else. People whose profile shows them only their own
  records won't see them, unless an access rule shares them.
- **Rules don't set each other off.** MissionFlow doesn't tell a plugin about
  changes it made itself.
- **Imports set off rules too.** Turn off rules that send email before a large
  import.
- Conditions can't test formulas, roll-ups or repeating sections. A lookup can
  only be tested for being blank.
- A rule does one thing. To do two, write two rules.
- There can be at most 200 rules.

**Only administrators can open the screen.** Rules act with the plugin's access,
not that of the person who wrote them, so don't give other profiles permission
to create or change **Rule records**.

## What's here

| Part | Where | What it does |
| --- | --- | --- |
| Object | `objects/rule.json` | Keeps each rule |
| Screen | `logic/screen.ts` | Lists the rules, and has the form to write one |
| Checks | `logic/check.ts` | Refuses to turn on a rule that couldn't work |
| Matching | `logic/match.ts` | Decides whether a change sets off a rule |
| Details | `logic/fill.ts` | Fills in `{{details}}` and turns them into values to save |
| Running | `logic/run.ts` | Runs the rules, and keeps how each one went |
| Tests | `tests/` | Use the plugin in a real MissionFlow, as staff would. See [its README](tests/README.md) |

The [plugins documentation](https://github.com/clutchlabsapp/mission-flow/blob/main/docs/admin/plugins.md)
explains every part of a plugin.
