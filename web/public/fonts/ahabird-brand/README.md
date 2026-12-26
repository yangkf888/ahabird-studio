# AhaBird brand font subset

- Font: **Noto Sans SC**, static weight **600** (Semibold), normal style.
- File: `NotoSansSC-Semibold.brand.woff2` — **28,136 bytes**.
- Intended use: the fixed “灵光鸟” / “AhaBird” wordmark and “从想法到成品，交给 Agent” headline.
- Coverage: printable ASCII (`U+0020–U+007E`), `灵光鸟从想法到成品交给`, and `，。！？：；、“”‘’（）—·`.
- License: SIL Open Font License 1.1. The unmodified upstream license is included in `OFL.txt`.

## Source

Downloaded on 2026-09-28 from the official Google Fonts repository:

- Font: https://github.com/google/fonts/blob/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf
- License: https://github.com/google/fonts/blob/main/ofl/notosanssc/OFL.txt
- Original font SHA-256: `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`
- Subset SHA-256: `dba05b7e5b10b044399163df280769b9fb813af46d7f1efb07fe1272a73181ff`

The upstream variable font was instantiated at `wght=600` using fontTools with
`updateFontNames=False`, then subset with all name IDs/languages, glyph names,
and applicable layout features retained. The font's internal name and copyright
records are unchanged. In particular, the upstream `Thin` name records describe
its original variable default; the delivered outlines and OS/2 weight are 600.
The OFL reserved name is `Source`, which is not used as this font's family name.

## CSS integration

Use a scoped CSS family alias, without rewriting the font's internal metadata:

```css
@font-face {
  font-family: 'AhaBird Brand';
  src: url('/fonts/ahabird-brand/NotoSansSC-Semibold.brand.woff2') format('woff2');
  font-style: normal;
  font-weight: 600;
  font-display: swap;
}
```

Apply the family to the wordmark and fixed headline only, with `font-weight: 600`
and the application's existing Chinese sans-serif fallback. Other Chinese text
is intentionally outside this subset. No new project/runtime dependency is needed.
