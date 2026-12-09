export const matterStatuses = Object.freeze(["intake", "active", "on_hold", "closed"]);
export const eventTypes = Object.freeze([
  "status.changed",
  "hold.placed",
  "hold.released",
  "deadline.added",
  "filing.recorded",
]);

const transitions = {
  intake: ["active", "on_hold", "closed"],
  active: ["on_hold", "closed"],
  on_hold: ["active", "closed"],
  closed: [],
};

function requiredText(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required`);
  return value.trim();
}

function timestamp(value, field) {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new Error(`${field} must be a valid date-time`);
  }
  return new Date(value).toISOString();
}

export function createMatter(input, now = new Date().toISOString()) {
  const id = requiredText(input.id, "id");
  if (!Array.isArray(input.parties ?? [])) throw new Error("parties must be an array");
  const parties = (input.parties ?? []).map((party, index) => ({
    name: requiredText(party?.name, `parties[${index}].name`),
    role: requiredText(party?.role, `parties[${index}].role`),
  }));
  const initialStatus = input.status ?? "intake";
  if (!matterStatuses.includes(initialStatus)) throw new Error("status is invalid");
  if (initialStatus !== "intake") throw new Error("new matters must start in intake");

  return {
    id,
    title: requiredText(input.title, "title"),
    jurisdiction: requiredText(input.jurisdiction, "jurisdiction"),
    docketNumber: input.docketNumber == null ? null : requiredText(input.docketNumber, "docketNumber"),
    status: "intake",
    parties,
    deadlines: [],
    filings: [],
    holds: [],
    version: 1,
    createdAt: timestamp(now, "createdAt"),
    updatedAt: timestamp(now, "updatedAt"),
    history: [{ type: "matter.created", at: timestamp(now, "createdAt"), details: { status: "intake" } }],
  };
}

export function applyMatterEvent(matter, event, now = new Date().toISOString()) {
  if (!eventTypes.includes(event.type)) throw new Error("event type is invalid");
  const at = timestamp(now, "event time");
  const updated = structuredClone(matter);
  const details = {};

  if (event.type === "status.changed") {
    if (!transitions[updated.status]?.includes(event.status)) {
      throw new Error(`status cannot change from ${updated.status} to ${event.status}`);
    }
    if (event.status === "active" && updated.holds.length) throw new Error("active holds prevent activation");
    updated.status = event.status;
    details.status = event.status;
  } else if (event.type === "hold.placed") {
    const hold = {
      id: requiredText(event.id, "hold id"),
      reason: requiredText(event.reason, "hold reason"),
      placedAt: at,
    };
    if (updated.holds.some((item) => item.id === hold.id)) throw new Error("hold id already exists");
    updated.holds.push(hold);
    if (updated.status !== "closed") updated.status = "on_hold";
    details.hold = hold;
  } else if (event.type === "hold.released") {
    const id = requiredText(event.id, "hold id");
    const index = updated.holds.findIndex((hold) => hold.id === id);
    if (index < 0) throw new Error("hold was not found");
    const [hold] = updated.holds.splice(index, 1);
    details.hold = { ...hold, releasedAt: at };
    if (!updated.holds.length && updated.status === "on_hold") updated.status = "active";
  } else if (event.type === "deadline.added") {
    const deadline = {
      id: requiredText(event.id, "deadline id"),
      title: requiredText(event.title, "deadline title"),
      dueAt: timestamp(event.dueAt, "deadline dueAt"),
      status: "open",
    };
    if (updated.deadlines.some((item) => item.id === deadline.id)) throw new Error("deadline id already exists");
    updated.deadlines.push(deadline);
    details.deadline = deadline;
  } else if (event.type === "filing.recorded") {
    if (updated.status !== "active" || updated.holds.length) throw new Error("filings require an active matter with no holds");
    const filing = {
      id: requiredText(event.id, "filing id"),
      title: requiredText(event.title, "filing title"),
      filedAt: timestamp(event.filedAt ?? at, "filedAt"),
      reference: event.reference == null ? null : requiredText(event.reference, "filing reference"),
    };
    if (updated.filings.some((item) => item.id === filing.id)) throw new Error("filing id already exists");
    updated.filings.push(filing);
    details.filing = filing;
  }

  updated.version += 1;
  updated.updatedAt = at;
  updated.history.push({ type: event.type, at, details });
  return updated;
}
