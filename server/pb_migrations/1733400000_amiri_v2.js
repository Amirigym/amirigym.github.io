/// <reference path="../pb_data/types.d.ts" />
// v2: profile (photo, cover, age, height, weight, theme), diet/supplement plans, payments, health, voice messages, richer logs
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const img = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/gif"];
  if (!users.fields.getByName("cover")) users.fields.add(new FileField({ name: "cover", maxSelect: 1, maxSize: 8000000, mimeTypes: img }));
  const av = users.fields.getByName("avatar"); if (av) { av.maxSize = 8000000; av.mimeTypes = img; }
  for (const [n, max] of [["age", 120], ["height", 260], ["weight", 400]]) if (!users.fields.getByName(n)) users.fields.add(new NumberField({ name: n, min: 0, max: max }));
  if (!users.fields.getByName("theme")) users.fields.add(new TextField({ name: "theme", max: 20 }));
  if (!users.fields.getByName("gender")) users.fields.add(new TextField({ name: "gender", max: 10 }));
  app.save(users);

  const ts = () => [
    { type: "autodate", name: "created", onCreate: true },
    { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
  ];
  const both = "coach = @request.auth.id || trainee = @request.auth.id";
  const coachOnlyCreate = '@request.auth.role = "coach" && @request.body.coach = @request.auth.id && @request.body.trainee.coach = @request.auth.id';
  const coachOnlyUpdate = "coach = @request.auth.id && (@request.body.coach:isset = false || @request.body.coach = @request.auth.id) && (@request.body.trainee:isset = false || @request.body.trainee = trainee)";

  // diet / supplement / medicine plans written by the coach
  app.save(new Collection({
    type: "base", name: "plans",
    listRule: both, viewRule: both, createRule: coachOnlyCreate, updateRule: coachOnlyUpdate, deleteRule: "coach = @request.auth.id",
    fields: [
      { type: "relation", name: "trainee", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { type: "relation", name: "coach", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { type: "select", name: "kind", required: true, maxSelect: 1, values: ["diet", "supp"] },
      { type: "text", name: "text", max: 20000 },
      ...ts(),
    ],
    indexes: ["CREATE UNIQUE INDEX idx_plans_key ON plans (trainee, kind)"],
  }));

  // money: fees and payments (only the trainee and the coach see them)
  app.save(new Collection({
    type: "base", name: "payments",
    listRule: both, viewRule: both, createRule: coachOnlyCreate, updateRule: coachOnlyUpdate, deleteRule: "coach = @request.auth.id",
    fields: [
      { type: "relation", name: "trainee", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { type: "relation", name: "coach", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { type: "select", name: "kind", required: true, maxSelect: 1, values: ["fee", "paid"] },
      { type: "number", name: "amount", min: 0 },
      { type: "text", name: "d", max: 10 },
      { type: "text", name: "note", max: 300 },
      ...ts(),
    ],
  }));

  // health: daily steps and heart rate (trainee writes, coach reads)
  const hb = "trainee = @request.auth.id || coach = @request.auth.id";
  app.save(new Collection({
    type: "base", name: "health",
    listRule: hb, viewRule: hb,
    createRule: "@request.body.trainee = @request.auth.id && @request.body.coach = @request.auth.coach",
    updateRule: "trainee = @request.auth.id && (@request.body.trainee:isset = false || @request.body.trainee = trainee) && (@request.body.coach:isset = false || @request.body.coach = coach)",
    deleteRule: "trainee = @request.auth.id",
    fields: [
      { type: "relation", name: "trainee", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { type: "relation", name: "coach", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { type: "text", name: "d", required: true, max: 10 },
      { type: "number", name: "steps", min: 0 },
      { type: "number", name: "hr", min: 0, max: 260 },
      { type: "text", name: "note", max: 300 },
      ...ts(),
    ],
    indexes: ["CREATE UNIQUE INDEX idx_health_key ON health (trainee, d)"],
  }));

  // voice messages
  const msgs = app.findCollectionByNameOrId("messages");
  if (!msgs.fields.getByName("audio")) msgs.fields.add(new FileField({ name: "audio", maxSelect: 1, maxSize: 15000000, mimeTypes: ["audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/webm", "audio/ogg", "audio/wav", "video/mp4", "video/webm"] }));
  msgs.updateRule = "to = @request.auth.id && @request.body.text:isset = false && @request.body.image:isset = false && @request.body.audio:isset = false && @request.body.from:isset = false && @request.body.to:isset = false";
  app.save(msgs);

  // logs: per-movement sets for supersets + a note
  const logs = app.findCollectionByNameOrId("logs");
  if (!logs.fields.getByName("p")) logs.fields.add(new JSONField({ name: "p", maxSize: 40000 }));
  if (!logs.fields.getByName("note")) logs.fields.add(new TextField({ name: "note", max: 1000 }));
  app.save(logs);

  // photos: category for the coach's exercise library
  const photos = app.findCollectionByNameOrId("photos");
  if (!photos.fields.getByName("cat")) photos.fields.add(new TextField({ name: "cat", max: 40 }));
  app.save(photos);
}, (app) => {
  for (const n of ["plans", "payments", "health"]) { try { app.delete(app.findCollectionByNameOrId(n)); } catch (e) {} }
});
