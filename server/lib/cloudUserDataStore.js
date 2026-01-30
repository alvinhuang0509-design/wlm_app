const { createSupabaseUserDataStore } = require('./supabaseUserDataStore');
const { createMysqlUserDataStore } = require('./mysqlUserDataStore');
const { mysqlConfigured } = require('./mysqlPool');
const { supabaseConfig } = require('./supabase');

function provider() {
  const explicit = String(process.env.AUTH_PROVIDER || '').trim().toLowerCase();
  if (explicit) return explicit;
  if (mysqlConfigured()) return 'mysql';
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
  if (supabaseUrl || supabaseAnonKey) return 'supabase';
  return 'supabase';
}

function createCloudUserDataStore(req) {
  return provider() === 'mysql' ? createMysqlUserDataStore(req) : createSupabaseUserDataStore(req);
}

module.exports = { createCloudUserDataStore };
