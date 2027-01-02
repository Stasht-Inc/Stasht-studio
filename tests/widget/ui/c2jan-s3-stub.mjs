// A local stand-in for S3 (path-style), for the quote form live run (API .env AWS_ENDPOINT=http://127.0.0.1:8162,
// AWS_USE_PATH_STYLE_ENDPOINT=true). Objects live in a Map by path: PUT (with or without ?acl) → 200 + ETag, GET/HEAD →
// the bytes with their Content-Type (or 404), DELETE → 204. Query strings (presigned URLs, ?acl) are ignored. Each request
// is logged as {method, path, bytes} to the log file.   node tests/widget/ui/c2jan-s3-stub.mjs [port=8162] [log=./s3-stub.log]
// With S3_TLS_KEY / S3_TLS_CERT (a self-signed pair) the same objects are also served over https on S3_TLS_PORT (default
// port + 2): the widget only shows https attachment links (safeHttpsUrl), so the live run reads them there.
import http from 'node:http';
import https from 'node:https';
import { appendFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const PORT = Number(process.argv[2] || 8162);
const LOG = process.argv[3] || './s3-stub.log';
const objects = new Map();
const handler = (req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const acl = /[?&]acl(=|&|$)/.test(req.url);
    const body = Buffer.concat(chunks);
    appendFileSync(LOG, JSON.stringify({ method: req.method, path, bytes: body.length, acl }) + '\n');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'PUT') {
      if (!acl) objects.set(path, { body, type: req.headers['content-type'] || 'application/octet-stream' });
      res.writeHead(200, { ETag: `"${createHash('md5').update(body).digest('hex')}"` });
      return res.end();
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const o = objects.get(path);
      if (!o) { res.writeHead(404, { 'Content-Type': 'application/xml' }); return res.end('<Error><Code>NoSuchKey</Code></Error>'); }
      res.writeHead(200, { 'Content-Type': o.type, 'Content-Length': o.body.length, ETag: `"${createHash('md5').update(o.body).digest('hex')}"` });
      return res.end(req.method === 'HEAD' ? undefined : o.body);
    }
    if (req.method === 'DELETE') { objects.delete(path); res.writeHead(204); return res.end(); }
    res.writeHead(200);
    res.end();
  });
};
http.createServer(handler).listen(PORT, '127.0.0.1', () => console.log(`s3 stub on ${PORT}, log ${LOG}`));
if (process.env.S3_TLS_KEY && process.env.S3_TLS_CERT) {
  const tlsPort = Number(process.env.S3_TLS_PORT || PORT + 2);
  https.createServer({ key: readFileSync(process.env.S3_TLS_KEY), cert: readFileSync(process.env.S3_TLS_CERT) }, handler)
    .listen(tlsPort, '127.0.0.1', () => console.log(`s3 stub (https) on ${tlsPort}`));
}
