import test from "node:test";
import assert from "node:assert/strict";
import { applyMatterEvent, createMatter } from "../src/domain.mjs";
import { createApp } from "../src/server.mjs";

function fixture() {
  const matter = createMatter({
    id: "matter-1",
    title: "Northwind v. Contoso",
    jurisdiction: "Example County",
    parties: [{ name: "Northwind", role: "claimant" }, { name: "Contoso", role: "respondent" }],
  }, "2026-01-01T00:00:00.000Z");
  return matter;
}

test("creates a bounded legal matter with an initial audit record", () => {
  const matter = fixture();
  assert.equal(matter.status, "intake");
  assert.equal(matter.version, 1);
  assert.equal(matter.parties.length, 2);
  assert.equal(matter.history[0].type, "matter.created");
});

test("rejects incomplete matters and invalid event dates", () => {
  assert.throws(() => createMatter({ id: "m", title: "Only a title" }), /jurisdiction is required/);
  assert.throws(() => applyMatterEvent(fixture(), {
    type: "deadline.added", id: "d1", title: "Response", dueAt: "not-a-date",
  }), /valid date-time/);
});

test("tracks state changes, deadlines and filing records; a hold prevents filing", () => {
  let matter = applyMatterEvent(fixture(), { type: "status.changed", status: "active" }, "2026-01-02T00:00:00Z");
  matter = applyMatterEvent(matter, {
    type: "deadline.added", id: "answer", title: "Answer due", dueAt: "2026-02-01T00:00:00Z",
  }, "2026-01-03T00:00:00Z");
  matter = applyMatterEvent(matter, { type: "hold.placed", id: "discovery", reason: "Preservation review" }, "2026-01-04T00:00:00Z");
  assert.throws(() => applyMatterEvent(matter, {
    type: "filing.recorded", id: "f1", title: "Answer filed",
  }), /active matter with no holds/);
  matter = applyMatterEvent(matter, { type: "hold.released", id: "discovery" }, "2026-01-05T00:00:00Z");
  matter = applyMatterEvent(matter, {
    type: "filing.recorded", id: "f1", title: "Answer filed", reference: "D-102",
  }, "2026-01-06T00:00:00Z");
  assert.equal(matter.status, "active");
  assert.equal(matter.deadlines[0].status, "open");
  assert.equal(matter.filings[0].reference, "D-102");
  assert.equal(matter.history.length, 6);
});

test("closed matters are terminal", () => {
  const closed = applyMatterEvent(fixture(), { type: "status.changed", status: "closed" });
  assert.throws(() => applyMatterEvent(closed, { type: "status.changed", status: "active" }), /cannot change/);
});

test("HTTP API persists matters and returns the event-updated twin", async (t) => {
  let records = [];
  const app = createApp({
    store: { load: async () => structuredClone(records), save: async (value) => { records = structuredClone(value); } },
    clock: () => "2026-01-01T00:00:00.000Z",
  });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const created = await fetch(`${base}/matters`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "api-matter", title: "API matter", jurisdiction: "Example" }),
  });
  assert.equal(created.status, 201);
  const event = await fetch(`${base}/matters/api-matter/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "status.changed", status: "active" }),
  });
  assert.equal(event.status, 200);
  assert.equal((await event.json()).status, "active");
  assert.equal((await (await fetch(`${base}/matters/api-matter`)).json()).version, 2);
});
