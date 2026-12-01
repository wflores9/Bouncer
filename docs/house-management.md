# House management acceptance
Server owner only, official #staff. No gate, role, wallet, moderation, Press Room, or Concierge mutations.
First install: /bouncer house artwork:<original approved PNG>. The 2,249,737-byte image is pinned by SHA-256 cdc5ef10b2ffb6bd97e3ee9f1646b2f686b6c1f2cf69dc93a64e472c6390146e.
The connector cannot transfer the original binary directly to GitHub; upload the original as a file, not a screenshot or recompressed photo. The bot verifies the Discord CDN origin, bounded response and hash.
Run /bouncer house-status for the persistent record. Repeating /bouncer house with no attachment checks the owned message and retries pinning only. A pending record prohibits automatic resend; manual review of Discord and persistent store required before any recovery. Do not delete pending state blindly.
Pre-production gates: full npm test, existing production commit/volume/single instance check, approved deployment. Live: owner installs once; verify rendered header and all three links using member account; rerun without attachment and verify same message ID; verify non-owner or wrong-channel denial; verify existing wallet gate and moderation remain operational. Pin failure is explicit, not a reason to widen global permissions.

Railway alternative qualification: pinned candidate, `npm ci && npm test` build gate and `npm test && npm start` startup gate. Both commands are declared in railway.json to avoid configuration precedence ambiguity. Deployment overlap is zero. Do not change credentials or the persistent volume. Two additional tests reload the actual on-disk Store after a completed or ambiguous install.

Updated matching banner replaces the theater artwork. Status now checks channel and thread identities read-only. Diagnostics never expose raw provider exceptions or bypass quarantine.

Controlled stale-record recovery: /bouncer house-status displays the recorded message ID. /bouncer house-recover message-id:<recorded ID> artwork:<current approved PNG> is owner-only in staff and requires exact Discord HTTP 404/code 10008, effective view/history/send/attach permissions and an empty House message history. Rechecks before send, retains the superseded record within pending/installed state, and never clears a quarantine. Existing, inaccessible or ambiguous messages and nonempty history block recovery. No deletion or role/permission changes.
