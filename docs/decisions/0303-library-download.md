# 0303 Download the library in small groups

Accepted on 19 December 2026. Refines the four background slots in 0073 for
an explicit library download only. Keep 0226, 0239 and 0241.

Carry forward the phone improvements from [#197](https://github.com/jfbaro/fluent/pull/197).
Keep the existing five-minute session check and shared edge cache. A longer
pass would delay blocking a lost phone. Keep the server's one-hour pause
during high load.

Start small. Send larger groups when files arrive promptly and fewer when
the network slows. Only the current group enters the queue. The visible
card, updates and Smart download keep their slots. The browser keeps the
verified recording in Cache Storage and skips a second HTTP cache entry.
Keep the existing digest check and durable receipt for every file.

Check available space before starting when the phone can tell us. A
learner's pause wins over a return to Wi-Fi or a restart. Resume an
interrupted download from the verified files after the first card.

We measured the time from tapping Download library to completion in
Chromium on the Mac. We used the same 600 recordings (18,101,184 bytes)
over local HTTP/2 with 120 ms of added delay. Three runs of the network
test on the code in 77bc4e03 took 20.42 to 20.61 seconds (median 20.45).
With groups they took 3.33 to 4.35 seconds (median 3.87). Each file was
requested once per run. A full library on a phone needs its own measurement.

The local release reuses three tones. Smart can finish all three while
the high load test opens Settings. The phone then shows 100% with no
download button. Reserve those tones in the two explicit transfer tests
(R304). R54 still covers competing requests. R172 still covers Smart.
