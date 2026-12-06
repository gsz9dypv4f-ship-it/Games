# Player profile and replay history
Open your profile, then **Match history**. It shows the newest 20 completed or quit battles available on this device. Your profile also shows collection progress alongside the existing badge, best trophies, wins and favourite card. Other people's public profiles cannot show your history.

Offline battles remain local. An online row is marked verified only using the connected match server's explicit result flag; an online replay is only offered when that server accepts the local seat's replay. Neither history nor its flags are used to calculate wins, rewards or leaderboard earnings. The records stay in separate browser storage scoped to each account (and a separate anonymous device scope), are not copied to the cloud/save code, and don't include account credentials.

Watch Replay is a read-only tactical board using the same deterministic core and replay format as the match. Play/pause and 0.5×, 1×, 2× and 4× speeds don't affect the original match. It checks stored final-state hashes and refuses incompatible recorded versions rather than interpreting them as current rules. Unsupported or unavailable replay data does not remove the history row.

## 390 × 845 review
[Profile](profile-history-proof/01-profile.png) · [History](profile-history-proof/02-history.png) · [Watch Replay](profile-history-proof/03-replay.png). The screenshots use the actual mobile sheets at an iPhone-size viewport without a live account. A local simulated match verifies a deterministic final hash, pausing, and advancement at 4×; the online row is a labelled fixture, not an assertion that a real remote result was verified.
