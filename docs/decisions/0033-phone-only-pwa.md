# 0033 A web app for phones, not an app store app

**Status.** Accepted. Recorded on 13 December 2026; the choice predates the decision records.

**Context.** Fluent needs iPhone and Android, offline study and a home screen icon, built by one person with no
budget for developer accounts or store reviews.

**Decision.** The learner app is a Progressive Web App made for phones and added to the home screen. There is no
native app and no store listing. It targets iOS 16.4 or later and Chrome on Android 111 or later. On a computer it
says it is made for phones ([0024](0024-home-screen-and-reminders.md)). The admin is a separate web app that also
works on a computer.

**Consequences.** One code base and instant updates without review. On iPhone, installing takes manual steps in
Safari, push needs the Home Screen app, and storage can be cleared by the system, so Fluent asks for persistent
storage and offers a backup file.
