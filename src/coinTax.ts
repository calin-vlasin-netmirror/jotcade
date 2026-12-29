/** Countries where Stripe files and pays the VAT or sales tax of a sale through Managed Payments.
 *  Read on 2026-12-29 from https://docs.stripe.com/payments/managed-payments/tax-compliance */
const covered=new Set(('CM EG GH KE NG UG ZA ZM ZW AM AU AZ BN GE HK ID IL IN JP KG KR KW KZ LA MO MY NP NZ PH QA SA SG TH TJ TR TW VN '+
  'AL BY CH GB GI IS LI MD NO RS UA AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK BB BM KY MX VG CA US').split(' '))
export const coveredByStripe=(country:string)=>covered.has(country)
