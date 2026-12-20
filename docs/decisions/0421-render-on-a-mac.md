# 0421 Render the screens on a Mac

Accepted on 20 December 2026. Amends the renders section of the [design guide](../design/README.md#renders).

The learner's type is the system font on Apple devices (SF Pro) and the bundled Inter elsewhere
(`--font` in `packages/shared/src/tokens.css`). Chromium on macOS resolves the system font to SF Pro, as an iPhone
does. Chromium on Linux, in a cloud container or on a CI runner, falls back to Inter. On 20 December
`npm run render:screens` in a Linux container changed all 112 renders: Inter sets wider than SF Pro, so lines wrapped
in other places (Offline downloads, Progress) although nothing in the app had changed.

**Decision.**

- Renders in `docs/design/rendered/` and the install screenshots in `apps/learner/src/assets/install/` are made on a
  Mac, so they show what an iPhone shows and a new render differs from the last only where the app changed.
- A render made elsewhere is for looking, not for committing.
- The design guide no longer says the renders use Inter.

**Cost.** A fresh set of renders needs the owner's Mac (directly, or through Remote Control).
