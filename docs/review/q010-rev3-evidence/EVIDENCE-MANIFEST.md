# Evidence manifest (Q-010-EVIDENCE-001)

**How these logs were produced:**
- Synthetic fixtures on a disposable PostgreSQL 16 cluster on loopback (127.0.0.1:54330), on Linux.
- The A logs come from branch `claude/q010-rev2-a-windows-fail-closed`; the C logs from `claude/q010-rev2-c-teacher-kyc-staff-only`.
- A "before" run uses the parent commit's code with the new test kept.

**Checksums:**
- SHA-256 sanitized: the file committed here.
- SHA-256 original: the unmodified workspace copy, which is not committed.
- Verify with `cd docs/review/q010-rev3-evidence/evidence && sha256sum -c ../SHA256SUMS.txt --ignore-missing`.

| File | Purpose | Sanitization | SHA-256 (sanitized) | SHA-256 (original) |
|---|---|---|---|---|
| `evidence/rev2a-before.log` | A failing-before: Windows fail-closed test on 1a22d25 (3 pass / 8 fail) | unchanged | `218c07ffd0c7589479154c7e057c9f7e0f7d5c7a7222d89cf056186a3c3127c9` | `218c07ffd0c7589479154c7e057c9f7e0f7d5c7a7222d89cf056186a3c3127c9` |
| `evidence/rev2a-kyc-private-permissions.log` | A regression: KYC private permissions (5/5) | unchanged | `da03700c75c0612db25f2bfdce19704a0ad34bf6ff23c41380305d778c566f08` | `da03700c75c0612db25f2bfdce19704a0ad34bf6ff23c41380305d778c566f08` |
| `evidence/rev2a-nonroot-kyc-private-permissions.log` | A regression non-root: KYC private permissions (5/5) | unchanged | `da03700c75c0612db25f2bfdce19704a0ad34bf6ff23c41380305d778c566f08` | `da03700c75c0612db25f2bfdce19704a0ad34bf6ff23c41380305d778c566f08` |
| `evidence/rev2a-nonroot-private-dir-hardening.log` | A regression: POSIX hardening non-root (20 pass, 2 skipped) | unchanged | `2c3aa3186d28b6b3fc2c6097cda4b468c43d045d2f572105f96bf17192b3d50e` | `2c3aa3186d28b6b3fc2c6097cda4b468c43d045d2f572105f96bf17192b3d50e` |
| `evidence/rev2a-nonroot-private-dir-windows-failclosed.log` | A passing-after, non-root run (11/11) | unchanged | `8122b96dd315316ee43313435dde49eccfab5a1467be6244f066a7d2cc5f1fcb` | `8122b96dd315316ee43313435dde49eccfab5a1467be6244f066a7d2cc5f1fcb` |
| `evidence/rev2a-nonroot-works-v8-private-storage.log` | A regression non-root: works v8 private storage (6/6) | unchanged | `c7755c92cb1fa9019c63216c80577eabf8c2cd8aeea62c8492e477e585790b63` | `c7755c92cb1fa9019c63216c80577eabf8c2cd8aeea62c8492e477e585790b63` |
| `evidence/rev2a-private-dir-hardening.log` | A regression: POSIX hardening as root (22/22) | unchanged | `4ac39f4c702ac454780da07921e70f348fbf64423bfde5616bd49a775a45a82b` | `4ac39f4c702ac454780da07921e70f348fbf64423bfde5616bd49a775a45a82b` |
| `evidence/rev2a-private-dir-windows-failclosed.log` | A passing-after: Windows fail-closed test (11/11) | unchanged | `8122b96dd315316ee43313435dde49eccfab5a1467be6244f066a7d2cc5f1fcb` | `8122b96dd315316ee43313435dde49eccfab5a1467be6244f066a7d2cc5f1fcb` |
| `evidence/rev2a-stage2b.log` | A regression: Stage 2B 01-10 (Works preview env) | unchanged | `561eaad4b6a84f59e95f48fe00f635a69aa80ebe856cce7a53808b08180f6beb` | `561eaad4b6a84f59e95f48fe00f635a69aa80ebe856cce7a53808b08180f6beb` |
| `evidence/rev2a-summary.log` | A regression summary (exit codes) | unchanged | `90053ecdafa6eeceef9c042a7bb10da2c0dd8c6a4c02a8da1937dab522d3bb4e` | `90053ecdafa6eeceef9c042a7bb10da2c0dd8c6a4c02a8da1937dab522d3bb4e` |
| `evidence/rev2a-v8-customer-gate.log` | A regression: v8-customer-gate | unchanged | `eb669d12d785bb20645280685c99466241b3ee57b879e2fa1ba64a143fad615b` | `eb669d12d785bb20645280685c99466241b3ee57b879e2fa1ba64a143fad615b` |
| `evidence/rev2a-wkme.log` | A regression: works-worker-me | unchanged | `f32271342dedb154f8c39cb58f34a444f9327b916bb5210031c118bfd59a7bec` | `f32271342dedb154f8c39cb58f34a444f9327b916bb5210031c118bfd59a7bec` |
| `evidence/rev2a-wkrs.log` | A regression: works-reschedule | unchanged | `cab8d6d3d968efbe102e6612b83547c804c3decd032263b784f6c7d6e30d5e8a` | `cab8d6d3d968efbe102e6612b83547c804c3decd032263b784f6c7d6e30d5e8a` |
| `evidence/rev2a-worker-pg.log` | A regression: worker-pg | unchanged | `843c3dbc81ab4e6649b71eefa2c7b94c68ea7e71dbc4789033bc9c29ad5a6d93` | `843c3dbc81ab4e6649b71eefa2c7b94c68ea7e71dbc4789033bc9c29ad5a6d93` |
| `evidence/rev2a-works-v8-policy.log` | A regression: works-v8-policy | unchanged | `a355365ebf7e251f422014fb21a721e150585589b0dbf53dcbd83714c04d6075` | `a355365ebf7e251f422014fb21a721e150585589b0dbf53dcbd83714c04d6075` |
| `evidence/rev2a-works-v8-private-storage.log` | A regression: works v8 private storage (6/6) | unchanged | `c7755c92cb1fa9019c63216c80577eabf8c2cd8aeea62c8492e477e585790b63` | `c7755c92cb1fa9019c63216c80577eabf8c2cd8aeea62c8492e477e585790b63` |
| `evidence/rev2a-works-worker-hardening.log` | A regression: works-worker-hardening | unchanged | `89e528983d5370c9389ac97da51b77f563c6d78bd1342b2dddd6e4dea1aa375c` | `89e528983d5370c9389ac97da51b77f563c6d78bd1342b2dddd6e4dea1aa375c` |
| `evidence/rev2a-zen-activity.log` | A regression: zen-activity | unchanged | `698c467c5e3282c12cddeccae99d9a69e2c7408ed497aa70490a5bd0231c2fb9` | `698c467c5e3282c12cddeccae99d9a69e2c7408ed497aa70490a5bd0231c2fb9` |
| `evidence/rev2c-actor-before.log` | C failing-before: adm-actor on 5fddc1b (25 / 4) | redacted synthetic ids | `3f2d887fa98aa20504ec4fd4b39a99750fb388bcc4f001ab058b4448c56b3df3` | `6596d379636f4ceb2a00c69085709331bfa501f4c473c595c8bebe3ea6265f19` |
| `evidence/rev2c-adm-actor.log` | C passing-after: adm-actor (29/29) | unchanged | `92c720024336d45516a812aad46cb57abef0fde5250506268da3041081efd3d8` | `92c720024336d45516a812aad46cb57abef0fde5250506268da3041081efd3d8` |
| `evidence/rev2c-adm-authz-pg.log` | C regression: adm-authz (77/77) | unchanged | `c60e23a03a675d3095ad159b6979701d4b37f1e793ba19c45985cfa9b4504f29` | `c60e23a03a675d3095ad159b6979701d4b37f1e793ba19c45985cfa9b4504f29` |
| `evidence/rev2c-adm-routes-pg.log` | C regression: adm-routes (74/74) | unchanged | `0a84d6921ebd13a1a57cf3867c6a73d73c13ab30af9c74d209952eb5060cd0d1` | `0a84d6921ebd13a1a57cf3867c6a73d73c13ab30af9c74d209952eb5060cd0d1` |
| `evidence/rev2c-adm-staff-pg.log` | C regression: adm-staff (70/70) | unchanged | `ab700a3e5d8268ef44b8bb788a0cfc9c539681b68ca99567aaa4766404404ba1` | `ab700a3e5d8268ef44b8bb788a0cfc9c539681b68ca99567aaa4766404404ba1` |
| `evidence/rev2c-after.log` | C passing-after: teacher-kyc-staff-only (44/44) | unchanged | `a70398386802450235bcdb5ef77476b31b635443e6b3455659707e818c2d269a` | `a70398386802450235bcdb5ef77476b31b635443e6b3455659707e818c2d269a` |
| `evidence/rev2c-approval.log` | C regression: approval-admin-e2e (6/6) | unchanged | `01d7866d54a3b8d4315fea82be720b56db2609c6882e1864354e958dda7b1bee` | `01d7866d54a3b8d4315fea82be720b56db2609c6882e1864354e958dda7b1bee` |
| `evidence/rev2c-before.log` | C failing-before: teacher-kyc-staff-only on 5fddc1b (17 pass / 27 fail) | redacted synthetic ids | `e6432b90ffa8bbed108bd23c081c508b9c4777d7126ca43d2317ee574606b4b0` | `0ef7ed8a1a0e6a126fd4893375a13f6a8b4402bebd07662b6e84fe60f9c17b7e` |
| `evidence/rev2c-d3b.log` | C regression: d3b (28/28) | unchanged | `e3432c25ba2916a95e9ca638cf32e032b57055f5a56d7ba6f97ad795d8ae97ee` | `e3432c25ba2916a95e9ca638cf32e032b57055f5a56d7ba6f97ad795d8ae97ee` |
| `evidence/rev2c-stage2b.log` | C regression: Stage 2B 01-08 | unchanged | `05d9e365fab827cecd26e6c2f62e0811e5d84f1490eae37c0b36fe0cedca7fbc` | `05d9e365fab827cecd26e6c2f62e0811e5d84f1490eae37c0b36fe0cedca7fbc` |
| `evidence/rev2c-summary.log` | C regression summary (exit codes) | unchanged | `0a7766d6cddf6b3a7e1fb231d31c946ed05a1c7029dc311ad739b89c943c316f` | `0a7766d6cddf6b3a7e1fb231d31c946ed05a1c7029dc311ad739b89c943c316f` |
| `evidence/rev2c-teacher-runtime.log` | C regression: teacher-runtime-http (94/94) | unchanged | `47908cfbde44af5f07439d534fbe9235094c4de853a17796a34d089d2bf00c9d` | `47908cfbde44af5f07439d534fbe9235094c4de853a17796a34d089d2bf00c9d` |

| `FINDINGS-PRESERVED.md` | Complete author findings record from the REV3 freeze (verbatim) | unchanged | `6bf12326a69b27fae15c282a71d9e5fe87da223ea3284a5b08ea8ee20f11525a` | identical |

**Sanitization rules applied:**
- UUIDs were replaced with `<uuid-redacted>`.
- JSON `id`, `user_id`, `staff_id`, `howdi_id` and `master_id` values were replaced with `<id-redacted>`.
- A pattern scan found no credentials, tokens, cookies, database URLs, passwords, private keys, emails, phone numbers or long hex secrets, before or after redaction.
