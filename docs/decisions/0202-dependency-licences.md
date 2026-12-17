# 0202 Check every dependency, including other platforms

**Accepted.** Read the complete npm lockfile. A Mac alone cannot show which binaries will be installed on Linux or Windows. Allow only reviewed licence expressions compatible with commercial use of Fluent under its MIT licence (0122). Keep each dependency’s own terms, including attribution and notices. Fail closed on missing, changed or unrecognised terms, even for a developer tool. A metadata check cannot certify compliance or inspect undisclosed bundled code.

The current lock includes 27 entries for axe-core, lightningcss and Sharp’s native support under MPL or LGPL terms. They are separate, unmodified tools for builds and tests. They are not shipped as part of the app. Pin the reviewed names, versions, terms and package integrity for this use only. Reject any of those packages as a runtime dependency. A new version needs a new review. Never infer permission to redistribute them under MIT.

See [Mozilla’s MPL FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/), the [LGPL](https://www.gnu.org/licenses/lgpl-3.0.html) and the [Open Source Initiative](https://opensource.org/faq). Fluent’s content and the Inter font remain separate under 0122.
