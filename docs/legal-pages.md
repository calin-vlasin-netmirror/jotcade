# Legal pages and AI marks

`/terms` and `/privacy` are drafts in English and Romanian. The texts are in `src/legal/texts.ts`. They describe what the code really does, so a change to stored data, retention, providers or cookies has to change them too. `legal.test.ts` compares the two languages and the numbers.

## Before launch

1. Fill in `src/legal/company.ts`: registered name, trade register number, CUI, address, contact address. Until then both pages show brackets and say that they are drafts, and `npm run check:production` lists what is missing.
2. A lawyer reviews both pages. Then set `reviewed` to the date. Points to raise:
   - The state of the Romanian bill on parental consent below 16.
   - Data processing agreements with Cloudflare, OpenAI, Anthropic, Resend and Google, and the legal basis for each transfer outside the EU.
   - The notice, reasons and appeal steps against the Digital Services Act for a company of this size.
   - Digital content rules (withdrawal, refunds, prices with VAT) before coins are sold.
3. Send account holders a note when a change matters.

## AI marks

Article 50 of the EU AI Act asks for two kinds of marks. This is how the site meets them. The lawyer should confirm it.

| What | Mark |
|---|---|
| Talking to an AI | The studio names its assistant "Jotcade AI", and a guide in a game is announced as an AI chat |
| Pictures from a model | `aiMark.ts` adds the IPTC term `trainedAlgorithmicMedia` as XMP inside each WebP file when it is served, so a download or an exported game keeps it. A file with a signed C2PA record is not changed. Imported pictures are not marked |
| Published games | The game page says "Made with AI" next to the creator. A ready-made format without AI changes does not |

3D models and sounds are data written by rules, so there is no media file to mark.
