# 0208 List journeys without a running Worker

**Accepted.** Keep the coverage inventory available after a clean install. Listing tests loads their modules before a local Worker has created any test credentials. Read the Ko-fi verification token only in the payment test. Still require it when that test runs (0013). Never create a fake site token to make discovery work.
