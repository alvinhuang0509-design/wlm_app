const mysql = require('mysql2/promise');

let pool = null;

function mysqlConfigured() {
  return Boolean(process.env.MYSQL_URL || process.env.MYSQL_HOST);
}

function getMysqlPool() {
  if (pool) return pool;
  if (!mysqlConfigured()) {
    throw new Error('MySQL is not configured (set MYSQL_URL or MYSQL_HOST/USER/PASSWORD/DATABASE)');
  }

  const url = process.env.MYSQL_URL;
  if (url) {
    pool = mysql.createPool(url);
    return pool;
  }

  pool = mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    charset: 'utf8mb4',
    dateStrings: true,
    timezone: 'Z',
    waitForConnections: true,
    connectionLimit: Number(process.env.MYSQL_POOL_SIZE || 10),
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
  });

  return pool;
}

module.exports = { mysqlConfigured, getMysqlPool };
