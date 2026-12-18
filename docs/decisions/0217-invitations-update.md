# 0217 Keep small updates within eleven files

**Accepted.** A change to the main script also changes the names of scripts that import it.
Giving Invitations its own file took a small update from eleven requests to twelve in both
browsers (R215). Keep the limit in [0189](0189-library-meaning.md).

Load the two screens in the About section of Settings together, as Study settings and Topics
already do. Opening either screen loads the other’s code too. Neither runs at launch. The
invitation list still opens only on request, and the QR generator stays separate and available
offline ([0214](0214-member-invitations.md)). No cache, manifest or storage format changes.
