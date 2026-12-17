# 0200 Interrupt downloads at the phone’s local server

**Accepted.** WebKit cannot hold service worker requests through [Playwright routing](https://playwright.dev/docs/service-workers). The five pre-login cases need no routing. The worker waits for sign-in (0113), so verify it controls the page and has no offline copy, then go offline. Give each of the three audio and update tests its own temporary loopback origin. Stop the specific download there and check what the phone shows before and after recovery. Use the real Worker, storage, service worker and sign-in code in both engines. No switch in the app, real account or external destination.

Keep Chrome for the six cases that require its touch input, storage quota, page termination controls or Android behaviour. They cannot prove physical iPhone behaviour.
