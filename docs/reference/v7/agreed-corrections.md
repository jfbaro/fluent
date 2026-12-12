This is the result I was hoping for. Fable independently reproduced our tests, confirmed that we resolved the major design defects, and **approved Fluent for implementation**\.

More importantly, its remaining criticisms are now about craftsmanship rather than fundamental product design.

We should address them, but I agree with Fable: another extensive round of theoretical design reviews would produce diminishing returns. The next meaningful improvements will come from using the actual application.

## 1\. How much have we improved?

v6

v7

---

Average v6 assessment

## 5.6 / 10

Average v7 assessment

## 7.0 / 10

Calculated from Fable's 14 design assessment dimensions, equally weighted. These are qualitative assessments, not objective usability measurements.

Seven out of ten is a good result for an interactive reference, but it is not our final quality target.

I would aim for at least 9/10 in craftsmanship, simplicity, accessibility and long-term usability. Achieving that requires a working application.

## 2\. My decisions on Fable's remaining findings

| Recommendation | Decision |
|--------|--------|
| Consistent rating terminology | Accept |
| Optional early review of imminent learning steps | Accept |
| Better desktop composition | Accept |
| Scrollable content separator | Accept |
| Meaningful workload forecast | Accept |
| Remove remaining specification contradictions | Accept |
| Fix one-pixel viewport overflow | Accept |
| Improve page title alignment | Accept |
| Neutral color for Add action | Accept |
| Improve empty Progress screen | Accept |
| Refine populated Progress typography | Accept |
| Simplify Settings controls | Accept |
| Localize palette names | Accept |
| Add details after quick capture | Accept |
| Replace raw source URLs with readable links | Accept |
| Ignore leading articles when sorting | Accept |
| Improve disabled Undo appearance | Accept |

None of these requires expanding the product's scope.

## 3\. Refine the rating buttons

I would preserve the three-rating model but use terminology consistently focused on the recall outcome.

- English
- Português
- Español
- Français
Current selection unavailable.

# Let alone

- [ ] Show introductory explanations \(Current selection unavailable.)

Proposed terminology for linguistic and small-screen validation. All three ratings retain equal visual emphasis.

The underlying FSRS values remain 1, 3 and 4. No statistical changes are required.

The terminology needs particular care for first-time encounters with unfamiliar expressions, so I would validate it during implementation rather than prematurely freeze these exact translations.

## 4\. Make the desktop version genuinely elegant

Fable is right: a mobile interface stretched vertically on a large monitor does not constitute good desktop design.

Proposed desktop composition. A deliberately bounded study workspace, rather than a phone interface stretched across the screen.

The rating positions would remain stable between cards, but the entire desktop study area would be more compact and composed.

## 5\. Improve the completion experience

I agree with allowing the user to voluntarily complete imminent learning steps.

# Caught up for now.

32 expressions reviewed today.

---

**3 more reviews in 8 minutes.**

[Review them now]

Optional early review. No artificial exercises or manufactured workload.

This would use the actual review time in FSRS. Early learning repetitions would not artificially inflate True Retention.

## 6\. Progress should look more editorial

I agree that our Progress screen still has too many large numbers. It should communicate three things clearly, with the remaining statistics available through disclosure.

# Progress

Estimated knowledge · Now

## 427 of 480

About 71 more recallable expressions than a month ago.

```svg
<svg viewBox="0 0 300 75" width="100%" xmlns="http://www.w3.org/2000/svg"><path d="M0 66 L25 62 L50 51 L75 54 L100 40 L125 43 L150 30 L175 34 L200 22 L225 24 L250 12 L275 14 L300 5" stroke="#36735b" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round" /><text x="0" y="74" font-size="9" fill="currentColor" opacity=".5">30 days ago</text><text x="300" y="74" text-anchor="end" font-size="9" fill="currentColor" opacity=".5">Today</text></svg>
```

---

- Today
- 7 days
- 30 days
Current selection unavailable.

**Retention**

# %

You remembered  of  scheduled recall attempts. Your target is 90%.

---

**Practice**

Reviews completed

New expressions studied

Days practiced

**of**

Illustrative data and revised visual hierarchy.

Less of a dashboard, more of a meaningful personal learning report.

## 7\. Performance remains non-negotiable

I would not sacrifice any of our performance requirements while implementing these refinements.

| Requirement | Target |
|--------|--------|
| Warm application launch | 500 ms |
| Rating to next expression | 50 ms |
| Cached audio playback | 100 ms |
| Initial compressed JS/CSS | Maximum 150 KB |
| Animation rendering | 60 FPS or better where supported |
| Prepared cards | Current + next three |
| Immutable asset caching | One year |
| Update eligibility | Every 12 hours while active |
| Content updates | Delta only |
| Audio updates | Changed or missing recordings only |
| Offline cached study | Zero required network requests |
| Production infrastructure | Cloudflare only |

Animations should communicate interaction and continuity without competing with the learning experience.

These remain engineering acceptance targets until measured on the production application.

## 8\. We should now implement

I would proceed in the following order, without another major specification revision.

1. **Final design corrections**
   
   Resolve Fable's remaining findings as the first implementation changes.
2. **Production design system**
   
   Implement the canonical CSS tokens, typography, icons, responsive layouts, palettes and motion system.
3. **First working vertical slice**
   
   Authentication, local storage, real FSRS scheduling, flashcards, pronunciation, undo and offline operation.
4. **Install on physical devices**
   
   Test on iPhone, Android and desktop. Refine spacing, gestures, typography and animations.
5. **Remaining user functionality**
   
   Library, quick capture, Progress, localization, Settings and backup/restore.
6. **Administration**
   
   Editorial approval, multilingual content management, Audio Studio, user management and releases.
7. **Production hardening**
   
   Cloudflare deployment, CDN, incremental updates, security, accessibility and performance validation.
8. **Final design approval**
   
   At least two weeks of real daily use, followed by a final independent review of the working application.

## 9\. Current readiness

| Area | Status |
|--------|--------|
| Product direction | Approved |
| Architecture | Defined |
| Product scope | Frozen |
| Independent design review | Passed for implementation |
| Critical prototype defects | Resolved and independently retested |
| Final craftsmanship refinements | Identified |
| Production implementation | Pending |
| Physical-device testing | Pending |
| Production release | Not approved |

I have assessed Fable's second review and made recommendations here; I have not yet modified the v7 package.

**We should stop designing Fluent in theory and start perfecting Fluent in practice.**

The goal remains unchanged: a timeless, beautifully crafted, exceptionally fast English vocabulary trainer that is a pleasure to use thousands of times.

No AI slop. No feature creep. No compromise on craftsmanship.