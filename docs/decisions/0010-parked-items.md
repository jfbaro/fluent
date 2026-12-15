# 0010 Parked items

Kept out of the first build on the owner's instruction ("leave the UK accents and anything else parked").

| Item | Where it is specified | What unparks it |
| --- | --- | --- |
| UK audio for expressions | Audio spec v2, decision 0005 | `--accents us,uk` in the audio tool and a UK voice ID; then `UK_RECORDINGS` brings back the accent choice ([0105](0105-no-accent-choice-before-uk-recordings.md)) |
| Anki export | Audio spec v1 | An owner decision that Anki is in scope |
| Custom domain and email sending | Decision 0008 | A domain on the Cloudflare account |
| In-app catalog editing and audio approval | Earlier v7 product guide | Editorial workflow decision; today the CSV is the editor |
| Cache spec items beyond a single Worker: zone Cache-Tag purge, separate origins | Cache spec 3.1, 8.1 | A custom domain with a zone CDN in front of the HTML |
| Physical-device certification (iOS and Android, VoiceOver, TalkBack) | Cache spec 14, product requirements | Owner test pass on real phones; field numbers in Admin › Usage |
