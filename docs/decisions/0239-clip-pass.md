# 0239 A five-minute pass for recordings

Accepted on 18 December 2026. Implements the recording part of 0154 and
narrows the exception to immediate revocation in 0235.

A day of access after a block is too long. Sign a five-minute clip pass
bound to the current session cookie and site. A verified session can
renew it. A pass alone cannot sign in, renew itself, read progress or
open Admin. Local sign-out clears it. A remote block or sign-out stops new
server clips within five minutes. Previously downloaded audio still works.

Check access before looking in a separate edge cache. Keep whole clips
there without cookies. A hit avoids R2. Keep ranges, HEAD and failures
on the existing path. A miss costs a local lookup. Measure that cost and
the saved account trips in staging. No extra phone request or launch work.

The cache is optional. When the runtime lacks the Cache API, read R2
after the same check. The local cost check exercises this path (R256).
