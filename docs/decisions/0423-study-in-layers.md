# 0423 Reveal the next card as soon as the answer is saved

Accepted on 20 December 2026. Extends 0072 and 0295. Keeps 0082, 0130 and 0149.
[0470](0470-the-card-moves-itself-and-comes-up-from-the-stack.md) retires the native pan below and the fade of
the next card. The early reveal stays.

The prototype could paint ten fixed expressions on a canvas. A real rating
can change the next expression. Show a quiet edge under the moving card.
After the local write, let the old face finish its slide on an inert copy.
The one live card can now show the actual next expression. If saving fails,
return to the same face. Offer Undo when the card leaves. The count still
changes when the dot arrives. Show the summary once the last card leaves
so its actions cannot overlap the previous answer. Reduce Motion keeps
the fade.

Use the [article’s native scrolling approach](https://rida.dev/blog/bypassing-ios-safari-60-fps-limit)
on phones that can pan the real card. A passive touch listener follows that
contact through release because the browser cancels its pointer when it
starts scrolling. Both inputs use the same rating rules. Leave long text,
buttons, keys and the pointer fallback available. A picture of the text
would lose text sizing and accessible controls. No hidden scroller, forced
refresh rate, new dependency or network request.

The contact handling and transfer of a running animation add about 0.6 KB
compressed to startup. The track, layer and flexible spacing (0424) add
about 0.3 KB of styles. Keep both offline with the first card. Allow 139 KB
at launch, 211.5 KB for all learner scripts, 14.9 KB for styles and 5,219 KB
for the offline release. No extra files to fetch.

[Compare the same drag and release in Day and Night](../design/reviews/0423).
See [PWA-01](../quality/platform-optimisations.md) for evidence and phone checks.
