# 0299 Keep the local Worker running during a learner update

Accepted on 18 December 2026. This changes only how tests build a new learner.

[Chrome on e117a602](https://github.com/jfbaro/fluent/actions/runs/50424904016/job/155583950090)
received the start of a sync reply and lost the rest. Each test release replaced
unchanged Admin and Worker files. Wrangler watched those files and restarted
during the request. Waiting after the build could never protect that reply.

Assemble only the learner for these tests. Check that the Worker files stay
untouched. Keep checking every console error. Normal builds and both sites
still get all the files.
