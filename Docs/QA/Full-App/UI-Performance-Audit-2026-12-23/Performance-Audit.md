# Performance audit

All numbers come from the local production build (`vite preview`, compressed) on a MacBook Air (Apple silicon), Chromium 161 at 390x844 (phone emulation), cold cache unless marked warm. Each figure is the median of 5 samples, with [min-max]. Percentiles are not given for 5 samples.

## Launch metrics: unthrottled (local broadband)
| Page | FCP ms | LCP ms median [min-max] | CLS | TBT ms | TTFB ms | Warm LCP ms | Transfer KB |
|---|---|---|---|---|---|---|---|
| Front page | 76 | 116 [104-132] | 0 | 0 | 2 | 80 | 542 |
| Overview | 80 | 164 [140-164] | 0 | 0 | 2 | 100 | 951 |
| Destinations list | 80 | 156 [128-164] | 0 | 0 | 1 | 104 | 889 |
| Destination guide (Sajek) | 60 | 136 [132-144] | 0 | 0 | 2 | 100 | 616 |
| Cost planner | 80 | 128 [108-132] | 0 | 0 | 1 | 88 | 387 |
| Offline packs | 60 | 120 [96-136] | 0 | 0 | 2 | 84 | 391 |

## Launch metrics: Slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up, CPU x4)
| Page | FCP ms | LCP ms median [min-max] | CLS | TBT ms | TTFB ms | Warm LCP ms | Transfer KB |
|---|---|---|---|---|---|---|---|
| Front page | 660 | 1904 [1888-1916] | 0.0005 | 0 | 151 | 116 | 542 |
| Overview | 676 | 1656 [1636-3460] | 0 | 0 | 151 | 288 | 379 |
| Destinations list | 672 | 3464 [1672-3644] | 0 | 0 | 151 | 312 | 548 |
| Destination guide (Sajek) | 664 | 3196 [3184-3204] | 0.0001 | 0 | 151 | 148 | 477 |
| Cost planner | 664 | 1604 [1596-1608] | 0 | 0 | 151 | 112 | 387 |
| Offline packs | 672 | 1604 [1576-1664] | 0.1385 | 0 | 151 | 112 | 391 |

## Launch metrics: Slow 3G (400 ms RTT, 400 kbps, CPU x4)
| Page | FCP ms | LCP ms median [min-max] | CLS | TBT ms | TTFB ms | Warm LCP ms | Transfer KB |
|---|---|---|---|---|---|---|---|
| Front page | 1752 | 7076 [7008-7160] | 0 | 0 | 401 | 1928 | 206 |
| Destination guide (Sajek) | 1752 | 6000 [1752-6016] | 0 | 0 | 401 | 196 | 199 |

Guide name and summary visible on Slow 3G (#156 method): **5507 ms** [5500-5534] (target 5000 ms).

## Lighthouse mobile (default simulated throttling), local build
| Page (local build) | Runs | Performance | Accessibility | Best practices | LCP ms (median) | TBT ms (each run) | CLS |
|---|---|---|---|---|---|---|---|
| / | 3 | 49, 86, 94 | 100 | 100 | 3897 | 4379, 43, 115 | 0.0008 |
| /destinations/ea432771-6cdb-542b-88f7-48815c949a43 | 3 | 80, 81, 81 | 98 | 100 | 4659 | 0, 0, 0 | 0.0001 |
| /overview | 3 | 79, 80, 79 | 100 | 100 | 4963 | 20, 0, 0 | 0.0001 |

The front page's first run had 4.4 s of total blocking time (cold browser start). The other two runs had 43 ms and 0 ms. The guide's only accessibility audit failure is `heading-order`.

## Bundle and project budget
- `npm run check:performance` (the project's own check): shell 986 KiB (budget 1024), entry JS 160 KiB gzip (200), CSS 16 KiB gzip (50), modelled guide visible 2.44 s. All within budget.
- The build warns that the entry chunk is 531 kB raw (165.6 kB gzip), over Vite's 500 kB warning.
- Service-worker precache: 45 entries, 950 KiB.

## Diagnosis notes
- **Destination list LCP:** the LCP element is the first card image (`bandarban.webp`, `loading=lazy`). Card images are 22-179 KB webp.
- **Guide:** the hero is eager with no `fetchpriority`, and map tiles start before it.
- **Offline packs:** the layout shift comes from the storage card and the size labels (F2).

## Findings
### F2: [Performance] Offline packs page jumps while it loads (layout shift 0.14-0.19 on Slow 4G)
**P3 / severity low / 5/5**. Issue: [#232](https://github.com/shahriar6130/Abhijatri/issues/232).

CLS median 0.1385 (max 0.1881) over 5 samples, and 0.138, 0.188 and 0.138 in 3 diagnostic runs. The storage card (154 px) collapses to nothing, then rows grow when the size labels such as "(২১ কেবি)" arrive.

*Cause (confirmed (diagnostic)):* Layout-shift entries point at the storage card and the save-list rows; neither reserves its final height.

*Evidence:* [launch_slow4g.json](performance/launch_slow4g.json), [diag_lcp_cls.json](performance/diag_lcp_cls.json)

### F3: [Performance] Slow first load on slow networks: guide and destination list show their main image late (LCP 3.2-3.5 s on Slow 4G, 6-7 s on Slow 3G)
**P2 / severity medium / 5/5 per page**. Issue: [#233](https://github.com/shahriar6130/Abhijatri/issues/233).

Slow 4G: destination list LCP median 3464 ms [1672-3644], guide 3196 ms; front page 1904 ms and overview 1656 ms are fine. Slow 3G: front page LCP 7076 ms, guide 6000 ms. Guide name and summary visible at 5507 ms [5500-5534] (target 5000 ms; #156 measured 7.5 s on `8fea266`, so this has improved). Lighthouse mobile (simulated): front page 86, overview 79, guide 81.

*Cause (confirmed (diagnostic) / suspected for the bundle):* On the list, the LCP element is the first card image, marked `loading="lazy"`. The guide hero is eager but has no `fetchpriority`, and OpenStreetMap tiles are requested before it. On Slow 3G the 531 kB (raw) entry chunk takes most of the time; Vite warns it is over 500 kB.

*Evidence:* [launch_slow4g.json](performance/launch_slow4g.json), [launch_slow3g_subset.json](performance/launch_slow3g_subset.json), [guide_visible_slow3g_156.json](performance/guide_visible_slow3g_156.json), [diag_lcp_cls.json](performance/diag_lcp_cls.json), [lighthouse](performance/lighthouse/)


## Project test suites on this commit
- **Backend pytest:** 1614 passed, 1 skipped, 0 failed (4 parallel parts on local databases).
- **Vitest:** frontend 706, staff 52 and ops 19 passed.
- **Build:** succeeds.
