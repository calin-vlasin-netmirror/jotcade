import limits from './staging-limits.json'

// Keep the default static Vite build offline. Only hosted builds use Worker APIs.
export const hostedProduction = import.meta.env.MODE === 'hostedproduction'
export const frostveilDemo = '/play/frostveil'
export const demoPath = hostedProduction ? '/play/rooftop-rush' : frostveilDemo
export const hosted = hostedProduction || import.meta.env.MODE === 'staging'
export const platformName = hostedProduction ? 'Production' : 'Staging'
export const dailyAttempts = hostedProduction ? 1000 : limits.stagingDailyAttempts
/** Checkout, paid plans, sponsors and the public market. Closed in production until real payments start. */
export const commerceOpen = hosted && !hostedProduction
