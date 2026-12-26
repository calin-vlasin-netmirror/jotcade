// Countries offered in the Jotcade staging pilot. Stripe makes the final
// eligibility decision for the selected country and business details.
export const connectCountries = [
  'RO','AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU',
  'IE','IT','LV','LT','LU','MT','NL','PL','PT','SK','SI','ES','SE',
] as const
export type ConnectCountry = (typeof connectCountries)[number]
