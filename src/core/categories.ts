export type Group = 'people' | 'official' | 'money' | 'organisations' | 'references' | 'technical' | 'content' | 'own';

/** What can be hidden. The name is also the label in the tag, the same in every interface language. */
export const CATEGORIES = {
  PERSON: { group: 'people', on: true },
  BIRTHDATE: { group: 'people', on: true },
  ADDRESS: { group: 'people', on: true },
  EMAIL: { group: 'people', on: true },
  PHONE: { group: 'people', on: true },
  USERNAME: { group: 'people', on: true },
  NATIONAL_ID: { group: 'official', on: true },
  DOCUMENT_ID: { group: 'official', on: true },
  INSURANCE_ID: { group: 'official', on: true },
  DATABOX: { group: 'official', on: true },
  VEHICLE: { group: 'official', on: true },
  CUSTOMER_ID: { group: 'official', on: true },
  ACCOUNT: { group: 'money', on: true },
  CARD: { group: 'money', on: true },
  COMPANY: { group: 'organisations', on: true },
  COMPANY_ID: { group: 'organisations', on: true },
  TAX_ID: { group: 'organisations', on: true },
  COMPANY_ADDRESS: { group: 'organisations', on: true },
  CONTRACT: { group: 'references', on: true },
  CASE: { group: 'references', on: true },
  PARCEL: { group: 'references', on: true },
  NETWORK: { group: 'technical', on: true },
  SECRET: { group: 'technical', on: true },
  URL: { group: 'technical', on: true },
  AMOUNT: { group: 'content', on: false },
  DATE: { group: 'content', on: false },
  AUTHORITY: { group: 'content', on: false },
  CUSTOM: { group: 'own', on: true },
} as const satisfies Record<string, { group: Group; on: boolean }>;

export type Category = keyof typeof CATEGORIES;

export const isCategory = (label: string): label is Category => Object.hasOwn(CATEGORIES, label);

export const defaultCategories = (): Set<Category> =>
  new Set((Object.keys(CATEGORIES) as Category[]).filter((c) => CATEGORIES[c].on));
