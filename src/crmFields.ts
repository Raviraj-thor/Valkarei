export const fields = {
  leads: [
    'firstName',
    'lastName',
    'company',
    'title',
    'email',
    'phone',
    'mobile',
    'website',
    'industry',
    'annualRevenue',
    'numberOfEmployees',
    'leadSource',
    'status',
    'rating',
    'description',
  ],
  accounts: [
    'name',
    'accountNumber',
    'website',
    'phone',
    'industry',
    'annualRevenue',
    'numberOfEmployees',
    'ownership',
    'type',
    'billingStreet',
    'billingCity',
    'billingState',
    'billingPostalCode',
    'billingCountry',
    'description',
  ],
  contacts: [
    'firstName',
    'lastName',
    'email',
    'phone',
    'mobile',
    'title',
    'department',
    'accountId',
    'mailingStreet',
    'mailingCity',
    'mailingState',
    'mailingPostalCode',
    'mailingCountry',
    'description',
  ],
  opportunities: [
    'name',
    'accountId',
    'primaryContactId',
    'amount',
    'stage',
    'probability',
    'closeDate',
    'leadSource',
    'type',
    'nextStep',
    'description',
  ],
}
export type Module = keyof typeof fields
export const kinds = Object.keys(fields) as Module[]
export const singular = {
  leads: 'Lead',
  accounts: 'Account',
  contacts: 'Contact',
  opportunities: 'Opportunity',
}
export const choices: Record<string, string[]> = {
  status: [
    'New',
    'Contacted',
    'Qualified',
    'Unqualified',
    'Working',
    'Converted',
  ],
  leadSource: [
    'Website',
    'Referral',
    'Advertisement',
    'Trade Show',
    'Cold Call',
    'Partner',
    'Other',
  ],
  rating: ['Hot', 'Warm', 'Cold'],
  stage: [
    'Prospecting',
    'Qualification',
    'Needs Analysis',
    'Proposal',
    'Negotiation',
    'Closed Won',
    'Closed Lost',
  ],
  accounts: ['Customer', 'Prospect', 'Partner', 'Competitor', 'Other'],
  opportunities: ['New Business', 'Existing Business', 'Renewal'],
}
export const optionsFor = (m: Module, key: string) =>
  choices[key === 'type' ? m : key]
export const numeric = [
  'amount',
  'annualRevenue',
  'numberOfEmployees',
  'probability',
]
export const mandatory = [
  'name',
  'lastName',
  'company',
  'status',
  'stage',
  'amount',
  'probability',
]
export const label = (key: string) =>
  key
    .replace(/Id$/, '')
    .replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase())
export const currency = (n: unknown) =>
  Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
