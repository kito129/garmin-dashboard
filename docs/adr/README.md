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

| ADR                            | Title                        | Status   | Milestone |
| ------------------------------ | ---------------------------- | -------- | --------- |
| [0000](0000-context-map.md)    | Bounded context map          | accepted | M0        |
| [0001](0001-backend-stack.md)  | Backend stack                | accepted | M0        |
| [0002](0002-migration-path.md) | Migration path               | accepted | M0        |
| [0003](0003-garmin-access.md)  | Garmin access for many users | accepted | M0        |
