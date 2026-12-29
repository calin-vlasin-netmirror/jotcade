# Legal pages and AI marks

`/terms` and `/privacy` are drafts in English and Romanian. The texts are in `src/legal/texts.ts`. They describe what the code really does, so a change to stored data, retention, providers or cookies has to change them too. `legal.test.ts` compares the two languages and the numbers.

## Before launch

1. Finish `src/legal/company.ts`. The name, state, control number, registered office and contact address are there. The contact address does not receive mail yet: create it, send it a test message and set `emailWorks` to that date before the pilot. Until this and the review are done both pages say that they are drafts, and `npm run check:production` lists what is missing. The federal tax number (EIN) is not published.
2. A lawyer reviews both pages. Then set `reviewed` to the date. Points to raise:
   - The state of the Romanian bill on parental consent below 16.
   - Data processing agreements with Cloudflare, OpenAI, Anthropic, Resend and Google, and the legal basis for each transfer outside the EU.
   - The notice, reasons and appeal steps against the Digital Services Act for a company of this size.
   - Digital content rules (withdrawal, refunds, prices with VAT) before coins are sold.
   - The company is registered in the State of Georgia, United States. The texts name Georgia law and keep the mandatory protection of the buyer's own country. Confirm this, and whether a representative in the EU and the UK is needed (GDPR art. 27, Digital Services Act art. 13) or the company has an office there.
   - State privacy and consumer laws in the United States, and whether state laws on minors' accounts apply to a site with reviews and comments.
   - Children, see below.
3. Send account holders a note when a change matters.

## Parents and children

Parents are the second audience after companies. They make games for their children and may want to earn with them later. The product works like this:

- The account, the requests to the AI and any later sale belong to an adult. Accounts start at 16.
- The child plays from an unlisted link without an account. Reviews, comments and AI chat with a guide need an account. Contests that ask for an email address need a player of at least 16.
- For a player without an account the site stores counts without a name, a short-lived digest of the internet address against abuse, and the text of a problem report.

Questions for the lawyer:

- Which duties come from games that are clearly meant for children: clear information for them (GDPR recital 58), an impact assessment, and the protection of minors under the Digital Services Act, art. 28.
- COPPA, the US rule on data of children under 13. It applies to a US company directly. The amended rule had to be met by [22 April 2026](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule). Ask whether a game that a parent makes for a child counts as directed to children, whether the short-lived address digest and the problem report fall under the exceptions, and whether a parent's consent or a written retention policy is needed before the pilot.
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
