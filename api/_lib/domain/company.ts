/** The company behind DESCU, as its tax certificate (Constancia de Situación Fiscal) says. Every page that names it reads it here. */
export const COMPANY = { name: 'MUECOTEC', legalName: 'MUECOTEC, S.A.S.', rfc: 'MUE240530948', street: 'Calle De la Arena 9', borough: 'Gustavo A. Madero', city: 'Ciudad de México', zip: '07790' } as const;
export const COMPANY_ADDRESS = `${COMPANY.street}, ${COMPANY.borough}, C.P. ${COMPANY.zip}, ${COMPANY.city}, México`;
