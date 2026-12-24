# Live Cost Planner review · 24 December 2026

Signed-in Chromium session on the [live planner](https://abhijatri.vercel.app/planner). Mobile viewports were emulated. Priorities are proposals. The deployed commit was not independently verified.

| Issue | Classification | Finding | Evidence |
|---|---|---|---|
| [#284](https://github.com/shahriar6130/Abhijatri/issues/284) | P1 · Layout defect | Sajek Valley selection overlaps field labels on narrow phones | [320 px, text overlaps both labels](sajek-en.png) · [390 px, text extends beyond the control](390-en.png) |
| [#285](https://github.com/shahriar6130/Abhijatri/issues/285) | P1 · Input defect | Bangla digits leave traveller count, days, nights and budget blank | [Empty traveller field and range error after entering ৪](bn-input.png) |
| [#286](https://github.com/shahriar6130/Abhijatri/issues/286) | P2 · Localization defect | Validation errors stay in Bangla after switching to English | [Bangla errors under English options](language.png) |
| [#287](https://github.com/shahriar6130/Abhijatri/issues/287) | P2 · UX improvement | Previous guide and review links remain active after changing destination | [Previous estimate warning](changed.png) · [Cox’s Bazar actions below the disabled Save button](links.png) |
| [#288](https://github.com/shahriar6130/Abhijatri/issues/288) | P2 · UX improvement | Show the budget verdict beside the estimated total | See issue notes |
| [#289](https://github.com/shahriar6130/Abhijatri/issues/289) | P2 · UX improvement | Make the new estimate visible after Calculate cost | See issue notes |
| [#290](https://github.com/shahriar6130/Abhijatri/issues/290) | P3 · UX improvement | Explain the difference between rounded per-person and group totals beside the amounts | See issue notes |
| [#291](https://github.com/shahriar6130/Abhijatri/issues/291) | P3 · Design suggestion | Use available desktop space to keep the trip summary in view | See issue notes |
