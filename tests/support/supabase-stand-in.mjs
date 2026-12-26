// Replaces supabase-js in the security test build; the test page supplies the fake.
export const createClient = (...args) => window.supabase.createClient(...args);
