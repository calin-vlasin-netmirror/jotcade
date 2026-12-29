// Only the private production entry points opt in at bundle time. No request
// headers or runtime bindings are trusted to choose origins or storage names.
declare const __JOTCADE_PRODUCTION__: boolean
export const productionBuild = typeof __JOTCADE_PRODUCTION__ !== 'undefined' && __JOTCADE_PRODUCTION__ === true
export const canonicalOrigin = productionBuild ? 'https://jotcade.com' : 'https://staging.jotcade.com'
export const websocketOrigin = productionBuild ? 'wss://jotcade.com' : 'wss://staging.jotcade.com'
export const studioStoreName = productionBuild ? 'jotcade-production-v1' : 'jotcade-staging-v1'
export const quotaName = productionBuild ? 'production-global' : 'staging-global'
/**
 * Real payments are a separate launch. Until then production has no checkout,
 * sponsors, public market or paid plans. Everything else matches staging.
 */
export const commerceOpen = !productionBuild
