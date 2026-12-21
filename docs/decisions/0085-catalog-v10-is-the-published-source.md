# 0085 Catalog v10, with the common idioms it lacked, is the published catalog

**Current scope.** [0440](0440-every-card-earns-its-place.md) regrades the catalog for Fluent's learner and removes
210 cards: 3,022 cards, 876 basic, 833 medium, 1,030 difficult and 283 very difficult.

**Status.** Accepted. Recorded on 13 December 2026. Supersedes
[0007](0007-catalog-v8-1-0-is-the-published-source.md) and amends
[0042](0042-common-idioms-are-covered.md) (which idioms the audit list keeps).

**Context.** The owner approved catalog v10.0.0 (3,107 rows), edited outside this repository from v8.1.0. It grades
every card in four bands and gives it a topic, which new cards follow ([0082](0082-new-cards-at-the-learners-level.md)).
Against the catalog published until now (2,719 rows) it keeps 2,350 cards, adds 757 and drops 369. Of the 369, 127 are
idioms added here after v8.1.0 for decision 0042 ("a piece of cake", "under the weather"), which the files v10 was
edited from never had. Asked, the owner chose to bring them back.

**Decision.**

- **One file, no version in its name.** `content/catalog/catalog.csv` is the single source of published text: the
  owner's v10.0.0 byte for byte, then 125 idiom rows. Git keeps the earlier versions, so a new catalog changes no path.
- **125 idioms come back, two do not.** "a whole new ball game" and "be down to earth" are taught by v10's "a whole new
  ballgame" and "down-to-earth" (0042: variants share one card). The 125 keep their IDs, texts and recordings.
- **Their grades.** v10's own idioms set the pattern: 54 are basic (taught early, easy to guess), 66 medium and 5
  difficult, all in the general topic, with the tier and priority v10 gives each band.
- **The audit list follows the owner's edit.** v10 also drops 21 cards, for 22 idioms of the list, that were already in
  v8.1.0 ("spill the beans", "the whole nine yards"). That was an editorial choice, so they leave
  `common-idioms.csv` too. It now holds 363 idioms, each with a card.
- **Columns.** 21 instead of 36. Nothing the app or the tools read was removed; `difficulty`, `editorial_track` and
  `workplace_register` are new.
- **IDs.** 355 of the new rows have an ID that is not the hash of their term. They are unique, well formed and the
  same in every working file since v9.1, so they stay: an ID only has to be unique and never change.

**Rules.** As in 0007: never change an existing ID, because a card's ID is its identity in every learner's history.

**Consequences.** 3,232 cards: 346 basic, 847 medium, 1,321 difficult and 718 very difficult. Learners keep their
history of the 244 cards that leave, which no longer appear. Six expressions are patterns ("not so much ... as ..."),
so the bold in an example reads the dots as the words that fill them. 12 cards have an example without their
expression, and show no bold. A fifth more cards make the text and indexes a phone needs to work offline larger: 4.7 MB
now and about 5.0 MB once every line is recorded, so that budget goes from 4,400 to 5,000 KB
(`tools/quality/budgets.json`).
