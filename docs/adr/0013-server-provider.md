---
status: accepted
date: 2026-12-28
decision-makers: owner
---

# 0013: Server provider

## Context and Problem

ADR-0004 chose a Hetzner CX33 or CPX32, and said to ask the owner again if neither could be ordered. On 2026-12-28 what Hetzner offered was far above what the owner wants to pay, so the owner set a limit of €15 a month, VAT included. The server must be x86, in the EU, with at least 8 GB of RAM.

## Considered Options

Prices from the providers' sites on 2026-12-28, per month with 22% VAT:

- Contabo Cloud VPS 6: 6 vCPU, 12 GB, 200 GB SSD. €10.13 with a one-month term. Some reviews report overloaded hosts.
- OVH VPS-2: 4 vCPU, 8 GB, 75 GB NVMe, from €8.80. The larger VPS-3 was only on offer in India.
- netcup VPS 1000 G12.5: 4 vCPU, 8 GB, 128 GB SSD, about €14.90 with a 12-month term.
- IONOS VPS L+: 4 vCPU, 8 GB, 240 GB NVMe, €8.54 for three months. The full price shown is €22 before VAT.

## Decision Outcome

**Contabo Cloud VPS 6, EU region, one-month term.** It costs the least per GB of RAM, and 12 GB leaves about 6 GB free over the 6 GB that ADR-0004 estimates. The short term is the answer to the reviews: if the host turns out slow, the server moves.

This replaces the "Server" paragraph of ADR-0004, and "Hetzner Cloud Firewall" there now means the Contabo Firewall. It also filters outside the server and drops all inbound traffic by default. The rest of ADR-0004 stands: images for `linux/amd64`, a 2 GB swap file, Coolify, and memory limits only after a week of measurements.

## Consequences

- The disk is SSD, not NVMe. Postgres and the telemetry share it, so disk wait is worth watching in the first week.
- Contabo's Auto Backup is off. It would cost €4.09 more and pass the limit. Backups are decided in M5, before any friend's data arrives.
- Moving to another provider means a new server, `provision.sh`, a new DNS record and a restored database. Nothing in the repo depends on Contabo.

## More Information

- Contabo: https://contabo.com/en/vps/, firewall https://docs.contabo.com/docs/network-services/firewall/
- OVH: https://www.ovhcloud.com/it/vps/
- netcup: https://www.netcup.com/en/server/vps
- IONOS: https://www.ionos.it/server/vps
