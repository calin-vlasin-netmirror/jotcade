// The owner fills these in. While one is missing, the pages say that they are a
// draft and the production check lists it. Everything here is public.
export const company={
  name:'NETMIRROR LLC',
  state:'Georgia, USA',
  register:'23195227', // Control number at the Georgia Secretary of State
  address:'1476 Dillard Heights Dr, Bethlehem, GA 30620, USA',
  email:'info@netmirror.tech', // For questions, complaints and data requests
  emailWorks:'',  // Date a test message arrived at that address, YYYY-MM-DD
  reviewed:'',    // Date the lawyer approved both pages, YYYY-MM-DD
}
export const missingDetails=()=>Object.entries(company).filter(([,value])=>!value).map(([key])=>key)
/** Shown in the texts. The site configuration enforces the same number. */
export const accountAge=16
export const updated='2026-12-29'
