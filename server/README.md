# Optional local OpenAI preview

The demo and the automated tests work without credentials. This development adapter is for one trusted operator on a loopback server. It never runs in a static build. Keep the development server private and avoid tunnels and reverse proxies.

1. Create a **development** project key with access to Responses and [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini). Verify access, credits and current prices in your [OpenAI project](https://platform.openai.com/).
2. In the project root beside `package.json`, create the ignored file `.dev.vars` locally. Enter the key after the first equals sign. Keep it out of chat, screenshots, logs, source control, `public/` and all `VITE_` variables. See [OpenAI key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).

   ```dotenv
   OPENAI_API_KEY=
   JOTCADE_ENABLE_AI=true
   ```

3. Restart `npm run dev` and open its local HTTP URL. A read-only request to `/api/preview` should return `{"enabled":true,"remaining":5}`. This only checks local configuration. A generation is the first metered call.
4. Try “Make a slow 30-second fox runner with double jump and sparse gaps.” The game should allow a second jump in the air. Check the [usage dashboard](https://platform.openai.com/usage) for actual consumption.
5. To switch off, set `JOTCADE_ENABLE_AI=false` and restart. Rotate a compromised key at the provider.

## Limits

Each request sends up to 500 prompt characters, the base settings and a [strict JSON schema](https://developers.openai.com/api/docs/guides/structured-outputs) to the [Responses API](https://developers.openai.com/api/docs/quickstart). We set `store: false` and cap output at 192 tokens. [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) still apply. A local test player must finish the generated course before the browser receives its settings.

The dev server accepts one active request and up to five attempts per server start, including errors and timeouts. There are no automatic retries. A server restart resets this counter. This is a local testing limit, and it provides no durable spending controls. Review [staging requirements](../docs/ADMIN-AND-OPENAI.md) before enabling shared access. Keep the staging key in the private generation Worker's secrets.
