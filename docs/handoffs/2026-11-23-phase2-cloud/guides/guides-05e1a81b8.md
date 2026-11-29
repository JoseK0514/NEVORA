# Guide build on 05e1a81b8 (Codex Owner workflows package + 08c6b63a)

`guides-05e1a81b8.bundle` holds one commit on ref `guides-05e1`: `6bf395aa7839457df8c1e2f80a8882be0d388095`, parent `05e1a81b8`, the six PDFs and
`manifest.json` only (`--date 2026-11-28`). No guide text changed (Codex's owner.md earned-time text is included as
committed).

    git fetch docs/handoffs/2026-11-23-phase2-cloud/guides/guides-05e1a81b8.bundle guides-05e1

Application hash `b19788b9372cc84f6e78e1eb8cf1dfc9d6c54f3bfd3d100f35c8391506e88476`; `check-manuals` verifies all six;
manual-publication and manual-bundle 57/57; pages: owner 10, manager-lead 4, employee 3, rondo 5, developer 7,
operations 7.

Checks: all 285 quoted labels exist at 05e1a81b8 (none gone since 8b7286bb); the removed strings that also appear in
guides are generic words or labels still present elsewhere (Save, Cancel, Week starts on, Publish change, Save draft).
Against the PDFs committed at 05e1a81b8 (Codex's build at 0146d34f): same words; only line wrapping differs because
that build used another browser's fonts (ArialMT footer, variable Inter instances); this build embeds Inter, JetBrains
Mono and the usual footer font, as all earlier builds. Owner pages 1–2 and 7–8 checked rendered; nothing past the
right margin.
