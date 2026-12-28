# Architecture

This folder holds the architecture in one place: the bounded context map (ADR-0000, `0000-context-map.md`) and the decision records below.

## Decision records

Each decision is one file, `NNNN-short-title.md`, in the [MADR 4](https://adr.github.io/madr/) format:

- YAML front matter: `status` (`proposed`, `accepted` or `superseded by NNNN`), `date`, `decision-makers: owner`.
- Sections: Context and Problem, Considered Options, Decision Outcome, Consequences, More Information (sources with dates).
- Under about 80 lines.

An accepted ADR does not change. A new decision gets a new ADR that supersedes the old one, and the old one's status says so.

Decisions are made just in time: the beta plan (`../superpowers/plans/2026-12-02-beta-roadmap-process.md`) decides what M1 needs, and each later decision is the first spike issue of its milestone.

## Index

| ADR                                      | Title                                       | Status   | Milestone |
| ---------------------------------------- | ------------------------------------------- | -------- | --------- |
| [0000](0000-context-map.md)              | Bounded context map                         | accepted | M0        |
| [0001](0001-backend-stack.md)            | Backend stack                               | accepted | M0        |
| [0002](0002-migration-path.md)           | Migration path                              | accepted | M0        |
| [0003](0003-garmin-access.md)            | Garmin access for many users                | accepted | M0        |
| [0004](0004-hosting-and-deploy.md)       | Hosting and deploy                          | accepted | M0        |
| [0005](0005-repo-layout-and-releases.md) | Repo layout, releases, CI and local compose | accepted | M0        |
| [0006](0006-api-contract.md)             | API contract between FastAPI and Next.js    | accepted | M0        |
| [0007](0007-observability.md)            | Observability                               | accepted | M0        |
| [0008](0008-testing-and-verification.md) | Testing and verification                    | accepted | M0        |
| [0009](0009-chart-layer.md)              | Chart layer and library                     | accepted | M1        |
| [0010](0010-identity-auth.md)            | Identity and login                          | accepted | M2        |
| [0011](0011-tenancy.md)                  | Tenancy                                     | accepted | M2        |
| [0012](0012-encryption-secrets.md)       | Encryption and secrets                      | accepted | M2        |
| [0013](0013-server-provider.md)          | Server provider                             | accepted | M1        |
