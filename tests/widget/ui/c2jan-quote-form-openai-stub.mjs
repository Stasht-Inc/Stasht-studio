// A local stand-in for OpenAI's chat completions, for the quote form live run (API .env OPENAI_BASE_URI). JSON requests (the
// "understand" call) get a plain question intent; every other call answers "Stub answer N" and logs whether the prompt carried
// the FLOW_ANSWERS block and the form's "Label: value" lines.  node tests/widget/ui/c2jan-quote-form-openai-stub.mjs [port=8161] [log]
import http from 'node:http';
import { appendFileSync } from 'node:fs';

const PORT = Number(process.argv[2] || 8161);
const LOG = process.argv[3] || './openai-stub.log';
let n = 0;
http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const body = JSON.parse(raw || '{}');
    const json = body.response_format?.type === 'json_object';
    const all = (body.messages || []).map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
    const content = json ? JSON.stringify({ intent: 'question', filters: {}, product_filters: {}, campaign_title: null }) : `Stub answer ${++n}`;
    if (!json) {
      const block = (all.match(/<<<FLOW_ANSWERS\n([\s\S]*?)\nFLOW_ANSWERS>>>/) || [])[1] || "";
      appendFileSync(LOG, JSON.stringify({ n, flow_answers: block.trim().slice(0, 1500), marker: all.includes('E2E-QUOTE-AI') }) + '\n');
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: `stub-${n}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: 'gpt-4o-mini',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  });
}).listen(PORT, '127.0.0.1', () => console.log(`openai stub on ${PORT}, log ${LOG}`));
