# Languages

The interface is written in English. Romanian is a list next to the code, so a page never needs two versions.

## How it works

- `src/i18n/jsx-runtime.ts` sits in front of React's own runtime (see `jsxImportSource` in `vite.config.ts`). Every visible text, label, hint and image description passes through `tr()`.
- `src/i18n/ro.json` has what players see. `src/i18n/ro-studio.json` has the rest and loads only on creator pages. English visitors download neither.
- A text without an entry stays in English. Nothing can break because of a missing line, so new texts can ship before they are translated.
- English is the main language and every visitor starts with it, whatever the browser asks for. Another language is a choice in the footer or in the profile. A change reloads the page.
- Contest pages keep the language that their organiser chose (`src/campaigns/words.ts`). Legal pages are separate documents (`src/legal`).
- Admin pages, the server bundles and the games themselves stay in English.

## Writing an entry

| In the key | Meaning |
|---|---|
| `#` | a number |
| `{}` | a name or another text |

| In the value | Meaning |
|---|---|
| `a\|b\|c` | the form for 1, for 2 to 19, and for 20 and more (`# joc\|# jocuri\|# de jocuri`) |
| `{}` | keeps the inserted text |
| `{*}` | translates the inserted text |

Names and numbers keep the same order on both sides.

## Text that people write

Titles, names, descriptions, messages and reviews must not be translated. Put them in an element with `dir="auto"` or in `<bdi>`. Use `known()` for a description that can also be one of ours.

## Checks

- `node scripts/ui-strings.mjs` lists the texts without Romanian. `--split` sorts new entries into the two lists.
- `node scripts/languages-local.mjs --screenshots` opens the pages in both languages, on a computer and a phone, and lists the texts left in English.
- `npx vitest run src/i18n` checks plurals, inserted names and personal texts.
