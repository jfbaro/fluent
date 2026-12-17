# 0192 Keep the combined release small

**Accepted.** Together the changes in 0178 through 0191 exceeded four budgets. Keep English and one file per translation (0083). Each translation ships just the values in English key order. A test checks every key, even when translators write them in another order. All four languages still work offline.

Use short component class names and fail the build if two would share one. Let the bundler inline constants. Omit the framework version marker and the unused preload helper in the single-script Admin.

In a local compressed build the learner’s opening scripts fell from 135.7 to 131.8 KB and styles from 14.3 to 13.7 KB. All learner scripts fell from 201.7 to 191.3 KB, so restore the earlier 193.5 KB limit. Admin scripts fell from 53.8 to 53.2 KB. No limit goes up.
