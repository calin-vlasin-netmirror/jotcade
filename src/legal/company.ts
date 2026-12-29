// The owner fills these in. While one is missing, the pages say that they are a
// draft and the production check lists it. Everything here is public.
export const company={
  name:'',        // Registered name, such as Example SRL
  register:'',    // Trade register number
  taxId:'',       // CUI
  address:'',     // Registered office
  email:'',       // For questions, complaints and data requests
  reviewed:'',    // Date the lawyer approved both pages, YYYY-MM-DD
}
export const missingDetails=()=>Object.entries(company).filter(([,value])=>!value).map(([key])=>key)
/** Shown in the texts. The site configuration enforces the same number. */
export const accountAge=16
export const updated='2026-12-29'
