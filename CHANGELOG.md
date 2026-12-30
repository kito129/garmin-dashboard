# Changelog

## [0.21.0](https://github.com/kito129/garmin-dashboard/compare/v0.20.0...v0.21.0) (2026-12-30)


### Features

* **identity:** add invite, signup and password reset links to the api ([#212](https://github.com/kito129/garmin-dashboard/issues/212)) ([9c4f799](https://github.com/kito129/garmin-dashboard/commit/9c4f799d8dda81ac0f74a9ab87b3cf0b1db5d2e2))

## [0.20.0](https://github.com/kito129/garmin-dashboard/compare/v0.19.0...v0.20.0) (2026-12-30)


### Features

* **identity:** use the api session in Next and log the smoke in as tester ([#210](https://github.com/kito129/garmin-dashboard/issues/210)) ([d5564d1](https://github.com/kito129/garmin-dashboard/commit/d5564d1c6fe0656debcc32acb7e96cb8b1224b94))


### Bug Fixes

* **platform:** send the project key from the error tunnel so browser errors arrive ([#209](https://github.com/kito129/garmin-dashboard/issues/209)) ([c17dd89](https://github.com/kito129/garmin-dashboard/commit/c17dd899f37d9aff372318eddfba87afab974d00))

## [0.19.0](https://github.com/kito129/garmin-dashboard/compare/v0.18.0...v0.19.0) (2026-12-30)


### Features

* **identity:** import the owner's settings and refresh the tester account ([#207](https://github.com/kito129/garmin-dashboard/issues/207)) ([427e344](https://github.com/kito129/garmin-dashboard/commit/427e34472be42a2c195fa4c3942b59f7f998730c))

## [0.18.0](https://github.com/kito129/garmin-dashboard/compare/v0.17.0...v0.18.0) (2026-12-30)


### Features

* **identity:** add login, logout, /api/me and create-user to the api ([#204](https://github.com/kito129/garmin-dashboard/issues/204)) ([601ed42](https://github.com/kito129/garmin-dashboard/commit/601ed42c22e3964f9e7d33d30cf4b1e32727c051))


### Bug Fixes

* **platform:** make the first VPS deploy reachable and stop the two crash loops ([#206](https://github.com/kito129/garmin-dashboard/issues/206)) ([989b76a](https://github.com/kito129/garmin-dashboard/commit/989b76a5f297ebb8ce5f9dffc638f8400312e9c5))

## [0.17.0](https://github.com/kito129/garmin-dashboard/compare/v0.16.0...v0.17.0) (2026-12-30)


### Features

* **identity:** encrypt stored provider keys and rotate them ([#202](https://github.com/kito129/garmin-dashboard/issues/202)) ([a9d7565](https://github.com/kito129/garmin-dashboard/commit/a9d7565d5948f73fbd634b2b6f9a498029f629fc))

## [0.16.0](https://github.com/kito129/garmin-dashboard/compare/v0.15.1...v0.16.0) (2026-12-28)


### Features

* **identity:** add the identity tables and a tenancy guard ([#196](https://github.com/kito129/garmin-dashboard/issues/196)) ([8b46284](https://github.com/kito129/garmin-dashboard/commit/8b46284a7c3ee8606361f330317b9fa41106a440))
* **identity:** list the ported api paths and the member deny rule ([#197](https://github.com/kito129/garmin-dashboard/issues/197)) ([c79e9d0](https://github.com/kito129/garmin-dashboard/commit/c79e9d09b6d5140561cdd8ca44050ea3920b69d3))

## [0.15.1](https://github.com/kito129/garmin-dashboard/compare/v0.15.0...v0.15.1) (2026-12-28)


### Bug Fixes

* **plan:** take the progress window length in the intro from the server ([#182](https://github.com/kito129/garmin-dashboard/issues/182)) ([3d4d2a2](https://github.com/kito129/garmin-dashboard/commit/3d4d2a231685d0ecac4eff79ffd5b6c885831c63))

## [0.15.0](https://github.com/kito129/garmin-dashboard/compare/v0.14.0...v0.15.0) (2026-12-27)


### Features

* **charts:** use Garmin's zone colors for zones, intensity, stress and the load calendar ([#179](https://github.com/kito129/garmin-dashboard/issues/179)) ([837585a](https://github.com/kito129/garmin-dashboard/commit/837585adbcf0c4dbc20f719da965920182471446))
* **plan:** show the plan as a month calendar and a 4-week view, with load against the plan ([#175](https://github.com/kito129/garmin-dashboard/issues/175)) ([6ff0d6e](https://github.com/kito129/garmin-dashboard/commit/6ff0d6e9ef5d519d939be1d44ce554ec7b6b6689))


### Bug Fixes

* **charts:** show each projection metric once in the tooltip and keep the volume and fitness chart options stable ([#176](https://github.com/kito129/garmin-dashboard/issues/176)) ([2cbce7c](https://github.com/kito129/garmin-dashboard/commit/2cbce7c9c0bddee04c06152991d8b289f6cbd0ea))

## [0.14.0](https://github.com/kito129/garmin-dashboard/compare/v0.13.0...v0.14.0) (2026-12-26)


### Features

* **charts:** draw the plan charts in the chart frame and guard against a bare EChart ([#170](https://github.com/kito129/garmin-dashboard/issues/170)) ([1219792](https://github.com/kito129/garmin-dashboard/commit/1219792b93f02f6115f2489b7227b31a12e1469f))

## [0.13.0](https://github.com/kito129/garmin-dashboard/compare/v0.12.0...v0.13.0) (2026-12-26)


### Features

* **charts:** draw the trends calendar and best-effort charts in the chart frame ([#165](https://github.com/kito129/garmin-dashboard/issues/165)) ([e53d4ec](https://github.com/kito129/garmin-dashboard/commit/e53d4ec5eef654942e7b65cff83338f214a5e9f3))

## [0.12.0](https://github.com/kito129/garmin-dashboard/compare/v0.11.0...v0.12.0) (2026-12-26)


### Features

* **charts:** draw the activity profile and split charts in the chart frame ([#163](https://github.com/kito129/garmin-dashboard/issues/163)) ([78b3747](https://github.com/kito129/garmin-dashboard/commit/78b3747dfda591f3251b66c1de37201ef2ce08bd))
* **charts:** draw the analysis charts in the chart frame ([#161](https://github.com/kito129/garmin-dashboard/issues/161)) ([d6fb0f9](https://github.com/kito129/garmin-dashboard/commit/d6fb0f997880a20ca6b63d5e0d6206d7c2576828))

## [0.11.0](https://github.com/kito129/garmin-dashboard/compare/v0.10.0...v0.11.0) (2026-12-26)


### Features

* **charts:** draw the health and daily charts in the chart frame ([#160](https://github.com/kito129/garmin-dashboard/issues/160)) ([0a3a6bb](https://github.com/kito129/garmin-dashboard/commit/0a3a6bb65c4c43b738207404ce893d6e32684c61))
* **charts:** move the compare chart into the chart frame ([#159](https://github.com/kito129/garmin-dashboard/issues/159)) ([35cdf17](https://github.com/kito129/garmin-dashboard/commit/35cdf1773e8f5255da972d95a414ea8d0796a4ca))
* **charts:** select a lap on the activity chart with a lap selector and lap bars ([#157](https://github.com/kito129/garmin-dashboard/issues/157)) ([4e4acfe](https://github.com/kito129/garmin-dashboard/commit/4e4acfea580905101e7d96b03253b2c3114ccf88))

## [0.10.0](https://github.com/kito129/garmin-dashboard/compare/v0.9.0...v0.10.0) (2026-12-25)


### Features

* **charts:** show stats for a range selected on the activity chart ([#153](https://github.com/kito129/garmin-dashboard/issues/153)) ([a46cbe6](https://github.com/kito129/garmin-dashboard/commit/a46cbe6034d18fa566f32cb2c84656123d283402))

## [0.9.0](https://github.com/kito129/garmin-dashboard/compare/v0.8.0...v0.9.0) (2026-12-24)


### Features

* **charts:** color the heart rate line by the athlete's HR zones ([#151](https://github.com/kito129/garmin-dashboard/issues/151)) ([92442f0](https://github.com/kito129/garmin-dashboard/commit/92442f0249abc6d1836739aad29fb691be0f806f))
* **charts:** plot pace on a speed scale on the activity charts ([#148](https://github.com/kito129/garmin-dashboard/issues/148)) ([fd92939](https://github.com/kito129/garmin-dashboard/commit/fd9293926dd660685dc38fe1977dee0e054dd2e7))
* **observability:** add error boundaries and report errors to GlitchTip ([#150](https://github.com/kito129/garmin-dashboard/issues/150)) ([2e06384](https://github.com/kito129/garmin-dashboard/commit/2e063840a674f07a426d7d690398bd708b60f6e0))

## [0.8.0](https://github.com/kito129/garmin-dashboard/compare/v0.7.0...v0.8.0) (2026-12-22)


### Features

* **charts:** overlay up to three activity metrics on one plot with color-matched y axes ([#144](https://github.com/kito129/garmin-dashboard/issues/144)) ([b0aa88c](https://github.com/kito129/garmin-dashboard/commit/b0aa88cb1ba5dfeea1e2ebd95dd0420f89660de7))

## [0.7.0](https://github.com/kito129/garmin-dashboard/compare/v0.6.0...v0.7.0) (2026-12-21)


### Features

* **api:** serve GET /api/version from FastAPI through the Next rewrite ([#138](https://github.com/kito129/garmin-dashboard/issues/138)) ([2ec33ad](https://github.com/kito129/garmin-dashboard/commit/2ec33ade3b14538fbbbb1d1ec6cc660e6cbdaa8b))
* **charts:** scrub, pinch zoom and full screen on touch for the activity chart ([#135](https://github.com/kito129/garmin-dashboard/issues/135)) ([a704e23](https://github.com/kito129/garmin-dashboard/commit/a704e23dcf5e110e4329e008408044e2bcbb3719))
* **charts:** show, hide and reorder the activity chart metrics, with taller panels ([#141](https://github.com/kito129/garmin-dashboard/issues/141)) ([93a7a4c](https://github.com/kito129/garmin-dashboard/commit/93a7a4cf41e3f451c6d2b25177d6fb984fc70c75))
* **charts:** thin gridlines on pace and heart rate, fewer zoom buttons on touch ([#137](https://github.com/kito129/garmin-dashboard/issues/137)) ([b75a2f0](https://github.com/kito129/garmin-dashboard/commit/b75a2f0b871acbc15f92ddeaac5fb4759e00ac9e))
* **settings:** say that background sync is disabled without a Garmin key ([#140](https://github.com/kito129/garmin-dashboard/issues/140)) ([70fa0fb](https://github.com/kito129/garmin-dashboard/commit/70fa0fb092493f6079faedbc430f1922a3c9b62f))

## [0.6.0](https://github.com/kito129/garmin-dashboard/compare/v0.5.1...v0.6.0) (2026-12-14)


### Features

* **charts:** add the chart frame with zoom buttons and responsive panel heights ([#132](https://github.com/kito129/garmin-dashboard/issues/132)) ([75fcb52](https://github.com/kito129/garmin-dashboard/commit/75fcb5234b8fc62ba7ff49c43d8b50b496140427))

## [0.5.1](https://github.com/kito129/garmin-dashboard/compare/v0.5.0...v0.5.1) (2026-12-10)


### Bug Fixes

* **analysis:** plot only easy runs in the Progress efficiency and pace scatters ([#99](https://github.com/kito129/garmin-dashboard/issues/99)) ([eab9a4b](https://github.com/kito129/garmin-dashboard/commit/eab9a4bba4e819ffcfb2c570844fa55c63672959))

## [0.5.0](https://github.com/kito129/garmin-dashboard/compare/v0.4.1...v0.5.0) (2026-12-03)


### Features

* **analysis:** add a run analysis page and a plan progress tab ([#13](https://github.com/kito129/garmin-dashboard/issues/13)) ([8cfcbe3](https://github.com/kito129/garmin-dashboard/commit/8cfcbe357c53ad7d63b996e418afd353aa61bde8))

## [0.4.1](https://github.com/kito129/garmin-dashboard/compare/v0.4.0...v0.4.1) (2026-12-01)


### Bug Fixes

* **deps:** patch hono, cross-spawn, esbuild and minimatch advisories ([#11](https://github.com/kito129/garmin-dashboard/issues/11)) ([5197724](https://github.com/kito129/garmin-dashboard/commit/5197724ef4454bcedaf94fd716b1354cc78c40b8))

## [0.4.0](https://github.com/kito129/garmin-dashboard/compare/v0.3.0...v0.4.0) (2026-12-01)


### Features

* make the HTTP API the only path between browser and server ([#7](https://github.com/kito129/garmin-dashboard/issues/7)) ([444f05d](https://github.com/kito129/garmin-dashboard/commit/444f05d6410674deb0d6de928cda514b85681fa7))

## [0.3.0](https://github.com/kito129/garmin-dashboard/compare/v0.2.0...v0.3.0) (2026-11-08)


### Features

* **plan:** training models, session rationale and weekly review v3 ([#3](https://github.com/kito129/garmin-dashboard/issues/3)) ([54fbe38](https://github.com/kito129/garmin-dashboard/commit/54fbe38cbc0905a0486b0cbc32c9b5c36cc79678))

## [0.2.0](https://github.com/kito129/garmin-dashboard/compare/v0.1.0...v0.2.0) (2026-11-08)


### Features

* add unslop skill ([9f5f4c7](https://github.com/kito129/garmin-dashboard/commit/9f5f4c78a24e8f629afdc1d105377db15dfd23c4))


### Bug Fixes

* remove troubleshooting ([30208e3](https://github.com/kito129/garmin-dashboard/commit/30208e35524b09cb71e8a8602eff1ff24110d6a1))
