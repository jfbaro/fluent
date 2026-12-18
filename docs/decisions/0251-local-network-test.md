# 0251 Keep the network test on its local Worker

Accepted on 18 December 2026. Extends [0073](0073-getting-the-most-from-http3.md).

The test edge resolved each incoming target as a URL. A different origin
could replace the configured Worker. Use the same loopback address check as
local publishing. Pass only a path and query to the fixed upstream connection.
Reject other request forms before forwarding. Tests using a remote Worker
must use a local fixture instead. This affects the local measurement only.
