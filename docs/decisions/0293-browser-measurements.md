# 0293 Measure the state the browser has reached

Accepted on 18 December 2026. Applies [0199](0199-light-journeys.md) to browser measurements.

In WebKit the Listen test counted buffered ranges, then read the end from
a different snapshot. A recording that emptied in between made the test
itself throw. Read one snapshot per event. Keep reporting page errors.

Three layout checks sampled a moving screen after a fixed delay. A title
could still have its earlier width, the player could still be entering and
a 44 pt button measured 43.999992 pt. Use the existing waits for the card,
navigation and rendering to settle before measuring. Keep the same width,
word breaks, hit targets and interactions. No new retries or longer timeouts.
