// A local stand-in for OpenAI's chat completions, for the Visitor question live run (API .env OPENAI_BASE_URI). JSON
// requests (the "understand" call) get a plain question intent; every other call answers "Stub answer N" and logs whether
// the owner's instructions were in the prompt. node tests/widget/ui/c31dec-openai-stub.mjs [port=8031] [log=./openai-stub.log]
import http from 'node:http';
import { appendFileSync } from 'node:fs';

const PORT = Number(process.argv[2] || 8031);
const LOG = process.argv[3] || './openai-stub.log';
let n = 0;
http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    const json = body.response_format?.type === 'json_object';
    const system = String(body.messages?.[0]?.content || '');
    const content = json ? JSON.stringify({ intent: 'question', filters: {}, product_filters: {}, campaign_title: null }) : `Stub answer ${++n}`;
    if (!json) appendFileSync(LOG, JSON.stringify({ n, owner_instructions: system.includes('<<<OWNER_INSTRUCTIONS'), has_e2e_marker: system.includes('E2E-ONLY-OAK'), last: body.messages?.at(-1)?.content?.slice(-200) }) + '\n');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: `stub-${n}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: 'gpt-4o-mini',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`openai stub on ${PORT}, log ${LOG}`));
