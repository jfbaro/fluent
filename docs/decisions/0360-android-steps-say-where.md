# 0360 Android install steps say where the menu is

Accepted on 20 December 2026. Amends [0088](0088-home-screen-steps-on-android-and-copy-link.md) and
[0296](0296-phone-install-menus.md). Keeps [0074](0074-home-screen-steps-point-at-the-button.md) and
[0294](0294-keep-install-steps.md) on libraries.

**Context.** The owner tried Fluent on Android and the steps did not say exactly what to do. Chrome got
"Open the menu." without saying which menu or where, then two menu names joined by "or". Chrome's own
confirmation, Install, was missing. The welcome button used the iPhone's words (Tela de Início) on Android,
where the system says tela inicial.

The owner asked for a proven library instead. We checked the current ones on 20 December 2026, by their code
and on Chrome, Samsung Internet and Firefox profiles in Portuguese:

- `@khmyznikov/pwa-install` 0.7.0 (September 2026, about 38 KB gzip plus Lit). On Android it uses the same
  `beforeinstallprompt` we use. Without it, its Install button did nothing, and its fallback says only "open your
  browser's menu".
- `pwa-add-to-homescreen` 4.6.0 (September 2026, about 7 KB plus images). It has the clearest Chrome screen: the
  ⋮ button "in the browser bar" and the exact item. It never offers Chrome's one-tap prompt on Android, shows
  nothing in Samsung Internet, gives Firefox Chrome's steps, and its Portuguese says "Tela de Inicio".
- PWABuilder's `pwainstall` has not changed since 2023.

No library can make a browser install a page. The browser decides. None was better on every browser.

**Decision.** Keep Fluent's own sheet and take the one idea that helps: say where the menu is and name one item.

- Chrome 150 and later: Tap ⋮ next to the address bar, then Install and create shortcut → Install, the way the
  iPhone steps already end with Add to Home Screen → Add. Chrome 150 renamed the item, so an older Chrome gets
  Add to Home screen → Install instead. Chrome is read from the user agent's
  major version, which Chrome still sends. "Next to the address bar" holds whether the bar is at the top or
  the bottom.
- Firefox: Tap ⋮ next to the address bar, then its own item as before.
- Samsung Internet: Tap ☰ in the bar at the bottom, then Add page to, Home screen, as before.
- Edge, Opera and other browsers keep the general steps, since their menus differ.
- On Android the action says Add to Home screen, in each language's Android words.

**Consequences.** The same number of steps, and no change in size beyond a few strings. Chrome may rename its item
again; the platform register lists it for the release check. Not yet seen on a real Android phone.
