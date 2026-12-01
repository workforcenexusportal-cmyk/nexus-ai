import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { contactProperties, leadStatusForLifecycle, parseHubspotEvents, verifyHubspotSignature } from "./hubspot";

const secret = "app-secret";
const url = "https://app.example.com/api/webhooks/hubspot";
const body = '[{"eventId":1,"subscriptionType":"contact.propertyChange"}]';
const now = 1_700_000_000_000;
const timestamp = String(now);
const signature = createHmac("sha256", secret).update(`POST${url}${body}${timestamp}`).digest("base64");
const valid = { method: "POST", url, body, signature, timestamp, secret, now };

test("verifyHubspotSignature accepts a correctly signed, fresh request", () => {
  assert.equal(verifyHubspotSignature(valid), true);
});

test("verifyHubspotSignature rejects tampering, staleness and missing headers", () => {
  assert.equal(verifyHubspotSignature({ ...valid, body: `${body} ` }), false);
  assert.equal(verifyHubspotSignature({ ...valid, url: `${url}?x=1` }), false);
  assert.equal(verifyHubspotSignature({ ...valid, secret: "other-secret" }), false);
  assert.equal(verifyHubspotSignature({ ...valid, now: now + 6 * 60 * 1000 }), false);
  assert.equal(verifyHubspotSignature({ ...valid, signature: null }), false);
  assert.equal(verifyHubspotSignature({ ...valid, timestamp: null }), false);
});

test("parseHubspotEvents builds a distinct key per delivery and skips malformed items", () => {
  const events = parseHubspotEvents([
    { eventId: 1, subscriptionId: 9, objectId: 42, occurredAt: 100, subscriptionType: "contact.propertyChange", propertyName: "lifecyclestage", propertyValue: "customer" },
    { eventId: 1, subscriptionId: 9, objectId: 43, occurredAt: 100, subscriptionType: "contact.creation" },
    { eventId: 2 },
    "not an event",
  ]);
  assert.equal(events.length, 2);
  assert.notEqual(events[0].key, events[1].key);
  assert.deepEqual(events[0], { key: "9:1:42:100", type: "contact.propertyChange", objectId: "42", propertyName: "lifecyclestage", propertyValue: "customer" });
});

test("lifecycle stages map to lead statuses and unknown stages are ignored", () => {
  assert.equal(leadStatusForLifecycle("SalesQualifiedLead"), "QUALIFIED");
  assert.equal(leadStatusForLifecycle("customer"), "WON");
  assert.equal(leadStatusForLifecycle("other"), null);
  assert.equal(leadStatusForLifecycle(null), null);
});

test("contactProperties splits the name and omits empty fields", () => {
  assert.deepEqual(contactProperties({ name: "Maria Anna Schneider", email: "maria@example.de", company: null }), {
    email: "maria@example.de",
    firstname: "Maria",
    lastname: "Anna Schneider",
    lifecyclestage: "lead",
  });
});
