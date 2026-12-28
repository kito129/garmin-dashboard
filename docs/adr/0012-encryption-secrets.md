---
status: accepted
date: 2026-12-28
decision-makers: owner
---

# 0012: Encryption and secrets

## Context and Problem

The VPS will hold friends' Garmin API keys and health data. They could leak through a copied disk or snapshot, a stolen backup, a database dump, or access by the hosting provider.

## Considered Options

1. Encrypt provider credentials in the application, and protect the rest with access control and encrypted backups.
2. A LUKS volume for the whole database, on top of option 1.
3. Encrypt health values in the application too.

## Decision Outcome

Option 1.

| Data                             | Protection                                                      |
| -------------------------------- | --------------------------------------------------------------- |
| Passwords                        | argon2 hashes                                                   |
| Session, invite and reset tokens | SHA-256 hashes, never stored in clear                           |
| Provider credentials             | `MultiFernet` in a SQLAlchemy column type                       |
| Activities and health data       | TLS, no published Postgres port, encrypted off-box backups (M5) |

- Keys come from `ENCRYPTION_KEYS`, a comma-separated list. The first key encrypts and all of them decrypt. A command re-encrypts every value with the first key, after which the old key can be removed.
- The api starts without `ENCRYPTION_KEYS`. Only saving or reading a credential fails, with a clear message, so a missing variable does not take the site down.
- The owner keeps the keys in a password manager and in Coolify, never in the repository, the image or a backup.
- A stored credential is never returned by the api and never logged.

LUKS is not used. A volume that unlocks at boot with a key on the same server protects little, and one that needs a manual unlock leaves the site down after every reboot. Encrypting health values in the application would stop the database from filtering and aggregating them.

## Consequences

- Someone with a copy of the disk or a snapshot can read health data, though not provider credentials, unless they also get the environment from the same disk. This risk is accepted for the beta.
- Losing every key means each friend enters their provider key again. No other data is lost.
- Until M5 there are no encrypted off-box backups. No friend is invited before that.

## More Information

- Spike #69. Deploy: ADR-0004.
- `cryptography` Fernet and `MultiFernet`, read 2026-12-28: https://cryptography.io/en/latest/fernet/
