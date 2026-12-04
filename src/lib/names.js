// A person's first name for a greeting or a sign-off: the first word, or ''.
export const firstWord = (name) => String(name || '').trim().split(/\s+/)[0] || ''

// The demo's made-up owner. Everywhere else the name comes from user_roles.
export const DEMO_OWNER_NAME = 'Chandler Atkinson'
