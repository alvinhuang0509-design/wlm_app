const fs = require('fs/promises');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');

async function readJson(filename, fallback) {
  try {
    const raw = await fs.readFile(path.join(dataDir, filename), 'utf8');
    const cleaned = raw.replace(/^\uFEFF/, '');
    return JSON.parse(cleaned);
  } catch {
    return fallback;
  }
}

async function writeJson(filename, data) {
  const target = path.join(dataDir, filename);
  const payload = JSON.stringify(data, null, 2);
  await fs.writeFile(target, payload, 'utf8');
}

module.exports = { readJson, writeJson, dataDir };
