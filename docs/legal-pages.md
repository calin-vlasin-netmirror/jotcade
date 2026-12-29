# Legal pages and AI marks

`/terms` and `/privacy` are drafts in English and Romanian. The texts are in `src/legal/texts.ts`. They describe what the code really does, so a change to stored data, retention, providers or cookies has to change them too. `legal.test.ts` compares the two languages and the numbers.

## Before launch

1. Fill in `src/legal/company.ts`. The name is there. The trade register number, tax number, registered office and contact address are missing. Until then both pages show brackets and say that they are drafts, and `npm run check:production` lists what is missing.
2. A lawyer reviews both pages. Then set `reviewed` to the date. Points to raise:
   - The state of the Romanian bill on parental consent below 16.
   - Data processing agreements with Cloudflare, OpenAI, Anthropic, Resend and Google, and the legal basis for each transfer outside the EU.
   - The notice, reasons and appeal steps against the Digital Services Act for a company of this size.
   - Digital content rules (withdrawal, refunds, prices with VAT) before coins are sold.
   - Where the company is registered. The texts assume Romania. A company outside the EU may need a representative in the EU (GDPR art. 27, Digital Services Act art. 13), another governing law and other authorities.
   - Children, see below.
3. Send account holders a note when a change matters.

## Parents and children

Parents are the second audience after companies. They make games for their children and may want to earn with them later. The product works like this:

- The account, the requests to the AI and any later sale belong to an adult. Accounts start at 16.
- The child plays from an unlisted link without an account. Reviews, comments and AI chat with a guide need an account. Contests that ask for an email address need a player of at least 16.
- For a player without an account the site stores counts without a name, a short-lived digest of the internet address against abuse, and the text of a problem report.

Questions for the lawyer:

- Which duties come from games that are clearly meant for children: clear information for them (GDPR recital 58), an impact assessment, and the protection of minors under the Digital Services Act, art. 28.
- Whether children in the United States can play, and what COPPA then asks for.
- Whether the AI providers accept a service whose results are made for children while adults write the requests.
- Who owns a game when the child gave the ideas, and what applies when the parent sells it.
- Whether 16 is still right for the parent's account, or whether selling should start at 18.

## AI marks

Article 50 of the EU AI Act asks for two kinds of marks. This is how the site meets them. The lawyer should confirm it.

| What | Mark |
|---|---|
| Talking to an AI | The studio names its assistant "Jotcade AI", and a guide in a game is announced as an AI chat |
| Pictures from a model | `aiMark.ts` adds the IPTC term `trainedAlgorithmicMedia` as XMP inside each WebP file when it is served, so a download or an exported game keeps it. A file with a signed C2PA record is not changed. Imported pictures are not marked |
| Published games | The game page says "Made with AI" next to the creator. A ready-made format without AI changes does not |

3D models and sounds are data written by rules, so there is no media file to mark.
