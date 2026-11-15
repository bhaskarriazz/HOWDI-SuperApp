# GoDaddy SMTP setup checklist

For the authorized mailbox administrator only:

1. Confirm `support@howdi.in` is an active GoDaddy Professional Email mailbox and that the administrator controls it.
2. Confirm the provider’s authenticated SMTP submission hostname and port (expected candidates are `smtp.secureserver.net` with TLS submission; verify in the account portal).
3. Create a dedicated credential for the HOWDI sender; do not reuse a personal password.
4. Store the credential in the approved protected secret store under a restricted target. Never place it in source, logs, chat, or environment dumps.
5. Restrict the adapter’s From address to `support@howdi.in`; recipient must come from the trusted Founder resolver.
6. Disable SMTP library debug/protocol logging and redact provider errors.
7. Test provider acceptance with a non-activation test message only after DB ledger tests pass. Do not send the Founder invitation during setup.
8. Reconcile accepted, rejected, and timeout/unknown outcomes in the durable ledger before enabling issuance.
