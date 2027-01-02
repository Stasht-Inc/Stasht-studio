// A local stand-in for OpenAI's chat completions, for the Ask us flow live run (API .env OPENAI_BASE_URI). JSON requests (the
// "understand" call) get a plain question intent; every other call answers "Stub answer N about the product" and logs whether
// the prompt named the tapped product (the seed's E2E-ASK-PRODUCT marker) and its flow answers.
//   node tests/widget/ui/c2jan-ask-us-flow-openai-stub.mjs [port=8171] [log]
import http from 'node:http';
import { appendFileSync } from 'node:fs';

const PORT = Number(process.argv[2] || 8171);
const LOG = process.argv[3] || './openai-stub.log';
let n = 0;
http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    const json = body.response_format?.type === 'json_object';
    const all = (body.messages || []).map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
    const product = (all.match(/4x8 (White Oak|Walnut)/) || [])[0] || null;
    const content = json ? JSON.stringify({ intent: 'question', filters: {}, product_filters: {}, campaign_title: null }) : `Stub answer ${++n} about the ${product || 'product'}.`;
    if (!json) appendFileSync(LOG, JSON.stringify({ n, product, marker: all.includes('E2E-ASK-PRODUCT'), flow_answers: ((all.match(/<<<FLOW_ANSWERS\n([\s\S]*?)\nFLOW_ANSWERS>>>/) || [])[1] || '').slice(0, 600) }) + '\n');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: `stub-${n}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: 'gpt-4o-mini',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`openai stub on ${PORT}, log ${LOG}`));
