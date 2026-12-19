---
title: "The Guardrail That Locked Us Out: Lessons on BreakGlass and Feature Flags"
description: "A release blocked by its own guardrails leads to lessons on BreakGlass, feature flags, and safer governance."
pubDate: 2026-12-06
tags:
  - governance
  - breakglass
  - feature-flags
  - release-pipelines
pillar: building-agents
draft: true
---

# The Guardrail That Locked Us Out
*Lessons on BreakGlass, feature flags, and shipping governance before it is ready*

I have been trying to push
I build a product about safe, governed AI agents. Approvals, audit trails, evidence, and gates are the heart of what we sell. So it is a little humbling to write this letter. For about six weeks, our own guardrails stopped us from shipping to production.

No customer was hurt. We do not have customers yet. But the lesson is too useful to keep to myself.

## What happened

We added a new traceability control. Every change had to carry an ID that linked it back to an approved plan. The idea was good. Auditors love that kind of chain.

The problem was timing. We turned the control on in *enforce* mode across our pull requests, our commits, our release pipeline, and our production deploy, while the systems that produce that evidence were still being built.

Then the problems came:

- Normal merges from the GitHub merge button could never carry the ID, so every promotion failed.
- The version running in production could not write the new receipts that the gate checked.
- At one point, the waiver for the control needed the control itself. It was a circle with no way out.

Each release needed its own custom exception. Each exception was code, so it went through the same gates it was trying to relax. Release after release, we built bridges instead of product.

## Lesson 1: Build your BreakGlass before you need it

"BreakGlass" is the emergency path. It is how a named, accountable person ships a known-good build when the normal path is broken.

We did not have one. When I finally said, "We have no customers. Break glass and ship it," we had to design the path under pressure. It worked. The release went live and was healthy. But a draft first reported success before anyone had verified it. That is exactly the kind of mistake that pressure creates.

A good BreakGlass plan answers these questions *in advance*:

1. **Who** can trigger it, and who must approve?
2. **What** does it skip? For example: soak time, staged rings.
3. **What** does it *never* skip? For example: the health check, the exact image identity, the audit record.
4. **How** is it recorded, so an auditor can see it later?
5. **How** do you reconcile afterward, so your records match reality?

BreakGlass is not a hole in your governance. It *is* governance, for the day the normal path fails.

## Lesson 2: New controls start in report mode

Every new gate should start by *observing*, not *blocking*. Let it run on real traffic. Let it tell you what it would have blocked. Fix the false alarms. Then turn on enforcement.

We later added report-only mode. By then, the control had spread into so many places that some paths ignored the new setting.

My rule now: **report first, enforce after it is proven.** Write down what "proven" means before you start, for example, "30 clean runs in report mode."

## Lesson 3: Every capability under test needs a switch

Feature flags are not only for product features. They are also for controls, policies, and pipelines. If a capability is still being tested, it needs a setting with three positions:

- **Off**: not running.
- **Report**: running, logging, not blocking.
- **Enforce**: running and blocking.

The switch should live in one place. Changing it should be quick, and it should leave an audit record. If the only way to turn a control down is to write a new exception and get it through the same control, you do not have a switch. You have a trap.

## Lesson 4: Keep cross-cutting controls in one place

Our control lived in many workflows and scripts. When we decided to remove it, we needed an eight-step plan. If the logic had sat behind one shared helper and one flag, removal would have been one change.

## Lesson 5: A gate that fails silently is a bug

One of our pipeline steps failed more than ten times with no error message. Each attempt cost an approval and an hour of reading logs. A gate must say *what* failed and *what to do next*. Silence wastes the most expensive resource you have: the attention of the person who approves things.

## Lesson 6: Watch for silence, not just failure

We noticed the stall because I noticed it. No alarm fired, because nothing "failed." The pipeline simply did not move. Now I want an alert for absence too: "No production release in 14 days."

## Lesson 7: Keep Copilot pointed at the finish line

Long sessions drift. One fix uncovers another. A side quest starts to look like the main road. Copilot was doing useful work, but useful is not the same as moving us toward production.

So I started steering the context on purpose. When the path changed, I asked Copilot to update the plan with plan V2 instead of letting the old plan quietly rot. I kept repeating the key goal: get the release through staging and into production. Then I had Copilot write the steps toward that goal directly in the session, so we could both see what was done, what was next, and what was blocking us.

It felt repetitive. It was supposed to. A written plan gives the agent a map, and the goal gives every step a reason to exist.

## What I am keeping

Not everything went wrong. We never rewrote history. We never faked evidence, even when that would have been faster. Every risky action had a named human approval. When we used BreakGlass, we verified the result independently and corrected the record. Those habits are the real product.

## The short version

- Build BreakGlass before you need it.
- Start every new control in report mode.
- Give every capability under test an off / report / enforce switch.
- Keep cross-cutting controls behind one interface.
- Make every gate explain itself.
- Alert on silence.
- When Copilot drifts, update the plan, restate the goal, and write the next steps down.

Governance exists to help you ship safely. When it stops you from shipping at all, it is not safe. It is just stuck.

With gratitude for the lessons,
**Jen**
