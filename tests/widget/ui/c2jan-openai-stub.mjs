// A local stand-in for OpenAI's chat completions, for the Chip person-request live run (API .env OPENAI_BASE_URI).
// JSON requests (the "understand" call) get a plain question intent. Any other call: WANTS_PERSON when the visitor's last
// line mentions "folks" (a person request in words the pattern check doesn't know), else "Stub answer N".
// node tests/widget/ui/c2jan-openai-stub.mjs [port=8121] [log=./openai-stub.log]
import http from 'node:http';
import { appendFileSync } from 'node:fs';

const PORT = Number(process.argv[2] || 8121);
const LOG = process.argv[3] || './openai-stub.log';
let n = 0;
http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    const json = body.response_format?.type === 'json_object';
    const system = String(body.messages?.[0]?.content || '');
    const last = String(body.messages?.at(-1)?.content || '').split('\n').at(-1) || '';
    const content = json
      ? JSON.stringify({ intent: 'question', filters: {}, product_filters: {}, campaign_title: null })
      : (/folks/i.test(last) ? 'WANTS_PERSON' : `Stub answer ${++n}`);
    if (!json) appendFileSync(LOG, JSON.stringify({ content, person_rule: system.includes('WANTS_PERSON'), nobody_online: system.includes('nobody from the team is in this chat'), last: last.slice(-120) }) + '\n');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: `stub-${n}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: 'gpt-4o-mini',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`openai stub on ${PORT}, log ${LOG}`));
