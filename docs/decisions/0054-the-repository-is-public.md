# 0054 The repository is public

**Status.** Accepted. Recorded on 13 December 2026. Amends [0016](0016-repository-ci-and-no-regressions.md)
(enforced checks and runner minutes), [0025](0025-quality-and-security-checks.md) (why these tools) and
[0041](0041-trunk-based-development.md) (auto-merge).

**Context.** On 13 December 2026 the owner made `jfbaro/fluent` public; Settings › About already sends issue
reports there ([0044](0044-share-fluent.md)). Three records were written for a private repository on GitHub's free
plan: GitHub would not enforce required checks or offer auto-merge without a paid plan (0016, 0041), CI had 2,000
runner minutes a month (0016), and CodeQL, secret scanning and dependency review needed a paid add-on (0025). For a
public repository, GitHub Free offers all of these at no cost.

**Decision.**

- **Runner minutes no longer limit CI.** GitHub's standard runners are free for public repositories, so the minute
  budget in 0016, and its advice to save runs, no longer apply.
- **The merge rule stays as it is.** A change reaches `main` only through a pull request whose checks are all green
  ([0016](0016-repository-ci-and-no-regressions.md), [0032](0032-how-pull-requests-land.md)). GitHub can now enforce
  that for free with a ruleset on `main` that requires the CI checks and refuses force pushes. Turning it on is a
  setting only the owner can change; until then the rule is kept by hand, as before.
- **Auto-merge waits for enforced checks.** Without them it would merge at once. Until then a green pull request is
  merged by hand, or by an agent asked to merge it.
- **The free tools of 0025 stay.** They run on every pull request and on a developer's machine. GitHub's own secret
  scanning, push protection, CodeQL and dependency review are free for a public repository too, and can be turned on
  in its security settings as a second opinion.
- **Nothing secret is in the repository.** The secrets check in CI reads the whole history on every change
  ([0025](0025-quality-and-security-checks.md)), and the Worker's secrets live in Cloudflare.

**Consequences.** Anyone can read how Fluent is built. A mistake in the history
would be public too, so the secrets check keeps running on every change. The backlog's "GitHub Pro" item is gone:
enforcing the checks is now an owner's setting.
