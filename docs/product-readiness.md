# Daftar pilot readiness

Daftar is an owner-controlled engineering workspace, with a dashboard and Office
showing the same persisted mission, specialist, review and check records.
A generated patch is a proposal. Task ticks require retained review evidence;
passing configured scripts is not proof that every user journey works.

## User setup versus service setup

A teammate's intended path is **sign in → accept invite → open project**. They do
not install Docker, create a Supabase project, generate a GitHub App secret or
configure database keys. Team chat and task discussion require no provider account.

The workspace owner connects the team's repository and selects verified agent
accounts. The service operator provisions the database, identity callback, GitHub
App and isolated execution backend once. Those operator steps must not become a
checklist presented to each teammate. The local checkout and transfer scripts
are pilot/operator tools, not the final hosted onboarding experience.

The free hosted frontend/API currently has a separate database from Testing-2.
Provider pairing is implemented, but a paired account alone does not activate
hosted mission workers. The current worker scope is one explicitly configured
workspace. Multi-workspace hosted scheduling, customer-facing account onboarding
and a completed hosted mission rehearsal remain release requirements.

## Agent decisions and resource control

The Manager proposes scope and an execution policy: at most eight engineering
tasks and one or two concurrent engineers. The Product Manager supplies concrete
acceptance criteria and dependencies within that allocation. The planning
artifact rejects an engineering task count above the manager's budget.

In specialist mode, each approved engineering task has a durable execution
record. The executor enforces the manager's concurrency choice and serializes
shared-file hazards even when tasks were described as independent. Legacy plans
retain the prior two-worker ceiling. The owner can choose one combined engineer
and a bounded one-to-three-attempt loop before execution. Independent review
and configured isolated checks remain required before the final PR decision.

The start dialog shows planned engineering request counts. These are not token
prices or guaranteed subscription quota usage: review, provider retries and
recovery can use additional allowance. Team chat makes no model calls. Actual
provider quota reporting and a durable per-mission usage ledger are still needed
before claiming a complete spending dashboard or a strict account-wide budget.

## Evidence required for release

- Local provider → repository source → proposed patch → isolated lint/build →
  independent reviewer → task evidence → owner PR decision.
- Browser acceptance for the specific changed interaction; distinguish this from
  automated root-route smoke checks.
- Real teammate invitation, session refresh, role permissions and chat delivery.
  Separate automated identities cover access and delivery regressions but do not
  replace the human rehearsal.
- Hosted execution while the operator's laptop is off, with reconnect and worker
  failure states that cannot resemble success.
- Free-tier limits stated honestly. The current Render service sleeps when idle;
  it cannot promise uninterrupted autonomous work.

GitHub publication is an owner decision on the exact retained patch. Merge and
production deployment are separate operations. Do not describe the whole product
as finished while hosted execution, ordinary-user onboarding and these release
checks remain incomplete.
