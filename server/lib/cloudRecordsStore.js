const supabaseRecordsStore = require('./supabaseRecordsStore');
const mysqlRecordsStore = require('./mysqlRecordsStore');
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

function listRecords(req) {
  return provider() === 'mysql' ? mysqlRecordsStore.listRecords(req) : supabaseRecordsStore.listRecords(req);
}

function listRawRecords(req) {
  return provider() === 'mysql' ? mysqlRecordsStore.listRawRecords(req) : supabaseRecordsStore.listRawRecords(req);
}

function getRawRecordById(req, id) {
  return provider() === 'mysql' ? mysqlRecordsStore.getRawRecordById(req, id) : supabaseRecordsStore.getRawRecordById(req, id);
}

function upsertRawRecords(req, records) {
  return provider() === 'mysql' ? mysqlRecordsStore.upsertRawRecords(req, records) : supabaseRecordsStore.upsertRawRecords(req, records);
}

module.exports = {
  listRecords,
  listRawRecords,
  getRawRecordById,
  upsertRawRecords,
};
