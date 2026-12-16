// Deepak 16 Dec 2026: a page-flow chat started with no message showed "Started from /" as if the visitor wrote it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowStartedNote, flowStartedPage } from '../../utils/flowStarted.ts';
import { flowStartedNote as coreNote } from '../../public/widget-core.js';
import { inboxExcerpt } from '../../utils/leadInbox.ts';

test('the server placeholder becomes a note; real messages are untouched', () => {
  assert.equal(flowStartedNote('Started from /'), 'Chat started on the home page');
  assert.equal(flowStartedNote('Started from /financing'), 'Chat started on /financing');
  assert.equal(flowStartedNote('Started from your website'), 'Chat started on your website');
  assert.equal(flowStartedNote('Started from / and I need a quote'), null);
  assert.equal(flowStartedNote('I started from scratch'), null);
  assert.equal(flowStartedNote(null), null);
  assert.equal(flowStartedPage('Started from /a b'), null);
});

test('the widget and Studio say the same', () => {
  for (const body of ['Started from /', 'Started from /x', 'Started from your website', 'hello']) {
    assert.equal(coreNote(body), flowStartedNote(body), body);
  }
});

test('the Leads list excerpt shows the note for a website chat only', () => {
  const lead = (m) => ({ latest_message: { direction: 'inbound', channel: 'widget', body: 'Started from /', ...m } });
  assert.equal(inboxExcerpt(lead({})).text, 'Chat started on the home page');
  assert.equal(inboxExcerpt(lead({ channel: 'sms' })).text, 'Started from /');
  assert.equal(inboxExcerpt(lead({ body: 'Hi there' })).text, 'Hi there');
});
