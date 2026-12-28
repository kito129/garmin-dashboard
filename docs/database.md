# Database

The api's Postgres schema, as the Alembic migrations in `backend/migrations/versions/` build it. The Next app's SQLite schema is separate and lives in `src/lib/db/schema.ts`.

Update this page in the same pull request as a new migration.

## Identity (`0002_identity`)

```mermaid
erDiagram
    users ||--o{ sessions : "signs in"
    users ||--o{ auth_links : "invites or resets"
    users ||--o{ user_settings : "saves"
    users ||--o{ provider_connections : "connects"

    users {
        bigint id PK
        text email UK "lower case"
        text password_hash
        text role "owner or member"
        boolean is_tester
        timestamptz created_at
    }
    sessions {
        text token_hash PK
        bigint user_id FK
        timestamptz created_at
        timestamptz expires_at
    }
    auth_links {
        text token_hash PK
        text kind "invite or reset"
        bigint user_id FK
        timestamptz created_at
        timestamptz expires_at
        timestamptz used_at "null until used"
    }
    user_settings {
        bigint user_id PK, FK
        text key PK
        jsonb value
        timestamptz updated_at
    }
    provider_connections {
        bigint id PK
        bigint user_id FK
        text provider "unique per user"
        text secret
        timestamptz created_at
        timestamptz updated_at
    }
```

| Table                  | What a row is                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `users`                | One account. There is at most one owner and at most one tester, never on the same row.                          |
| `sessions`             | One login. The table holds only a hash of the cookie's token.                                                   |
| `auth_links`           | One invite or reset link, single use. `user_id` is the owner who made an invite, or the account a reset is for. |
| `user_settings`        | One preference of one user, such as the dashboard layout.                                                       |
| `provider_connections` | One user's credential for one provider. `secret` will hold ciphertext.                                          |

Every `user_id` deletes with its user. A test (`backend/tests/test_tenancy.py`) fails for a new table without one, unless the table is on the shared allowlist, which today holds `users` only.

`alembic_version` also exists. Alembic uses it to record the current revision.
