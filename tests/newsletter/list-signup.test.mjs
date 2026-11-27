// Website signup form (Royal Wood task 11): the copyable examples on a list's management view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchSnippet, htmlFormSnippet, parseDomains } from '../../components/leads/lists/signupSnippets.ts';

const URL = 'https://restapi.stasht.com/api/react/public/lists/subscribe';
const KEY = 'ls_' + 'a1'.repeat(20);

test('the HTML form posts to the endpoint with the key, an email field and a hidden honeypot', () => {
  const html = htmlFormSnippet(URL, KEY);
  assert.match(html, new RegExp(`<form action="${URL}" method="post">`));
  assert.ok(html.includes(`<input type="hidden" name="key" value="${KEY}">`));
  assert.ok(html.includes('name="email"') && html.includes('required'));
  assert.match(html, /name="website" tabindex="-1"[^>]*left:-9999px/);
});

test('the fetch example sends JSON with the key', () => {
  const js = fetchSnippet(URL, KEY);
  assert.ok(js.includes(`fetch("${URL}"`));
  assert.ok(js.includes(`key: "${KEY}"`));
  assert.ok(js.includes("'Content-Type': 'application/json'"));
});

test('values are escaped in the HTML example', () => {
  assert.ok(htmlFormSnippet('https://x.test/"><script>', 'k').includes('https://x.test/&quot;&gt;&lt;script&gt;'));
});

test('redirect domains: one per line or comma separated, blanks dropped', () => {
  assert.deepEqual(parseDomains(' royalwoodshop.com \n\n www.royalwoodshop.com, shop.example.org '), ['royalwoodshop.com', 'www.royalwoodshop.com', 'shop.example.org']);
});

test('review M2: a warning explains what turning confirm-by-email off means', async () => {
  const { SINGLE_OPT_IN_WARNING } = await import('../../components/leads/lists/signupSnippets.ts');
  assert.match(SINGLE_OPT_IN_WARNING, /anyone can add any email address/i);
});

test('review I1: the examples never ask for a phone number', () => {
  assert.ok(!/phone/i.test(htmlFormSnippet(URL, KEY)) && !/phone/i.test(fetchSnippet(URL, KEY)));
});

test('notify emails (27 Nov): one per line, lower case, no duplicates; bad or more than 5 explained', async () => {
  const { parseEmails, checkNotifyEmails, MAX_NOTIFY_EMAILS } = await import('../../components/leads/lists/signupSnippets.ts');
  assert.deepEqual(parseEmails(' BGerrits@RoyalWoodShop.com \n\nbgerrits@royalwoodshop.com, chris@example.com'), ['bgerrits@royalwoodshop.com', 'chris@example.com']);
  assert.equal(checkNotifyEmails('a@example.com\nb@example.com'), null);
  assert.equal(checkNotifyEmails(''), null);
  assert.match(checkNotifyEmails('a@example.com\nnot-an-email'), /"not-an-email" isn't an email address/);
  assert.equal(MAX_NOTIFY_EMAILS, 5);
  assert.equal(checkNotifyEmails([1, 2, 3, 4, 5, 6].map((i) => `p${i}@example.com`).join('\n')), 'Add up to 5 email addresses.');
  assert.equal(checkNotifyEmails([1, 2, 3, 4, 5, 5].map((i) => `p${i}@example.com`).join('\n')), null);
});
