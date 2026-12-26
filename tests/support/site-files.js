'use strict';
// Answers a request for one of the built site's own files.
const fs = require('node:fs');
const path = require('node:path');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function siteFile(dir, pathname) {
  const file = path.join(dir, pathname === '/' ? 'index.html' : pathname);
  if (!fs.existsSync(file)) return { status: 404, body: '' };
  return { contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) };
}

module.exports = { siteFile };
