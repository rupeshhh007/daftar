# Daftar review desk

**Start with the decision.** A reviewer has five minutes between meetings. Can they find the edit nobody asked for, identify a missing test and leave useful feedback? [Try the offline prototype](review.html). All examples are fixtures. Nothing is submitted.

## What already exists

At local origin/main `ed6fc40`, the dashboard and separate Office share mission state. A team can approve a plan, assign and discuss tasks, retain a patch, run isolated checks, record criterion reviews and separately authorize a draft PR. The project already has a command palette and an activity timeline. See [pilot evidence](../product-readiness.md) for the distinction between local fixtures and the single hosted rehearsal. A hosted sign-in and invite round trip with two accounts still deserves a rehearsal before a public demo.

Separate uncommitted work includes mission briefings, annotations, follow-ups and project rules. Treat these as work in progress. Coordinate integration with the frontend owner.

## What people are asking for

- [Reddit workflow discussion](https://www.reddit.com/r/AI_Agents/comments/1yo2w3g/whats_your_actual_workflow_when_coding_with_ai/) describes small tasks, acceptance criteria and tests as ways to keep agent output reviewable. Keep the requirement alongside the diff.
- [Brian Long on LinkedIn](https://www.linkedin.com/posts/bcl23_two-weeks-ago-my-coding-agents-opened-about-activity-7511041465003732992--pWp) describes the difficulty of deciding which agent PRs deserve attention. Put unexplained edits first.
- [Siddhant Khare on LinkedIn](https://www.linkedin.com/posts/siddhantkhare24_the-review-queue-is-the-bottleneck-siddhant-activity-7488192383667568641-HEhk) asks what bounded the work and who accepted risk. Separate script outcomes, agent assessments and human decisions.
- [GitHub’s coding agent overview](https://github.blog/news-insights/product-news/github-copilot-meet-the-new-coding-agent/) already describes logs and draft PRs. Daftar can make the relationship between a requirement and the patch the main interaction.

These are qualitative signals. No user study or measured speedup is claimed.

## What changed on this branch

The existing publication panel displays backend text. Owners now see the first outstanding task and criterion when independent review has passed but acceptance is incomplete. The preview and any newly approved draft body list changed files, ordered by missing links, pending criteria and agent-reviewed counts. A criterion can reference multiple files. A link alone says nothing about correctness. An unlinked file is a reason to look, never an automatic rejection.

The guide exports no additional task descriptions, comments or review notes. It participates in the existing description approval digest. Existing retained drafts keep their approved text. The review panel still requires a passed isolated check before it can show a preview.

## In-app review workflow

1. Open a project overview or expand **Needs me** in its Office. In team mode the API checks membership before returning pending plan decisions. Owners also see unresolved criteria on the latest retained patch, requests for input and publication decisions. Local planning mode lists plan approvals only. The inbox refreshes on focus, after mission events and every 30 seconds while visible.
2. Open a criterion to land on **Review**. The desk highlights the requested criterion and maps its linked files. Inspect all files or filter to open questions. A file without a link needs a scope check. Criteria without files still appear in the task list. Verification requires owner evidence. Each save checks the build identity and criterion revision.
3. Compare the patch with its base, the previous retained attempt or the last earlier patch on which you recorded a criterion decision. Identical comparison targets appear once. Comparisons require the same repository, plan and base commit. Dropped changes restore the original file contents. File review labels always describe the current build. A previous verdict cannot verify a new patch.
4. Use **Add to feedback** to collect paths, choose a task and **Post to task**. The saved comment identifies the patch. Unsent text stays in memory while this review tab remains mounted. A replacement patch requires explicit confirmation to reuse that draft. Changing tabs or refreshing clears unsent text.
5. In **Office**, choose the mission and select **Replay mission**. Use the slider, arrow keys or milestone chooser. Replay reconstructs recorded activity with the current roster, stops at sequence gaps and hides decisions. Live events continue arriving while you inspect the past. **Return to live** fetches a fresh snapshot.

## Interview walkthrough

1. Open the sample desk. A cart mission changes shipping prices. Add that unrelated edit to feedback.
2. Inspect storage. Explain why a green build cannot establish account isolation. Add the missing account-switch test to feedback.
3. Filter open questions. Show that drafting feedback leaves both unresolved.
4. Switch to the real publication tests. Show a stale description rejected, then a withdrawn acceptance stopping the worker before GitHub writes. Explain the difference between a preview, an authorized draft and a merge.

For a usability pilot, give five developers the same patch with the current preview and the proposed desk in alternating order using comparable examples. Measure time to first correct finding, missed scope changes and mistaken beliefs about what was approved. Prioritize fewer missed findings over faster approval.
