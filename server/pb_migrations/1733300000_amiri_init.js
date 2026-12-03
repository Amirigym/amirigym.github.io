/// <reference path="../pb_data/types.d.ts" />
// Amiri gym app: collections + access rules
migrate((app) => {
  // ---- users (trainees + coach) ----
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new TextField({ name: "username", required: true, min: 3, max: 40, pattern: "^[a-z0-9_.-]+$" }));
  users.fields.add(new SelectField({ name: "role", required: true, maxSelect: 1, values: ["coach", "trainee"] }));
  users.fields.add(new RelationField({ name: "coach", collectionId: users.id, maxSelect: 1, cascadeDelete: false }));
  users.fields.add(new TextField({ name: "phone", max: 30 }));
  users.fields.add(new TextField({ name: "goal", max: 120 }));
  const email = users.fields.getByName("email");
  if (email) email.required = false;
  users.addIndex("idx_users_username", true, "username", "");
  users.passwordAuth.identityFields = ["username"];
  users.authToken.duration = 60 * 60 * 24 * 365; // stay logged in for a year
  app.save(users);
  const mine = "id = @request.auth.id || coach = @request.auth.id || id = @request.auth.coach";
  users.listRule = mine;
  users.viewRule = mine;
  users.createRule = ""; // validated in hooks
  users.updateRule = "id = @request.auth.id || coach = @request.auth.id";
  users.deleteRule = "coach = @request.auth.id";
  users.manageRule = "coach = @request.auth.id";
  app.save(users);

  const ts = () => [
    ({ type: "autodate", name: "created", onCreate: true }),
    ({ type: "autodate", name: "updated", onCreate: true, onUpdate: true }),
  ];
  const both = "coach = @request.auth.id || trainee = @request.auth.id";

  // ---- programs (one per trainee) ----
  const programs = new Collection({
    type: "base", name: "programs",
    listRule: both, viewRule: both,
    createRule: '@request.auth.role = "coach" && @request.body.coach = @request.auth.id && @request.body.trainee.coach = @request.auth.id',
    updateRule: 'coach = @request.auth.id && (@request.body.coach:isset = false || @request.body.coach = @request.auth.id)',
    deleteRule: "coach = @request.auth.id",
    fields: [
      ({ type: "relation", name: "trainee", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "relation", name: "coach", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "json", name: "data", maxSize: 2000000 }),
      ...ts(),
    ],
    indexes: ["CREATE UNIQUE INDEX idx_programs_trainee ON programs (trainee)"],
  });
  app.save(programs);

  // ---- logs (one per trainee/exercise/day) ----
  const logs = new Collection({
    type: "base", name: "logs",
    listRule: both, viewRule: both,
    createRule: '(@request.auth.role = "trainee" && @request.body.trainee = @request.auth.id && @request.body.coach = @request.auth.coach) || (@request.auth.role = "coach" && @request.body.coach = @request.auth.id && @request.body.trainee.coach = @request.auth.id)',
    updateRule: both + " && (@request.body.trainee:isset = false || @request.body.trainee = trainee) && (@request.body.coach:isset = false || @request.body.coach = coach)",
    deleteRule: both,
    fields: [
      ({ type: "relation", name: "trainee", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "relation", name: "coach", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "text", name: "ex", required: true, max: 40 }),
      ({ type: "text", name: "n", max: 200 }),
      ({ type: "text", name: "d", required: true, max: 10 }),
      ({ type: "json", name: "s", maxSize: 20000 }),
      ({ type: "bool", name: "ed" }),
      ...ts(),
    ],
    indexes: ["CREATE UNIQUE INDEX idx_logs_key ON logs (trainee, ex, d)", "CREATE INDEX idx_logs_d ON logs (d)"],
  });
  app.save(logs);

  // ---- messages (chat coach <-> trainee) ----
  const messages = new Collection({
    type: "base", name: "messages",
    listRule: "from = @request.auth.id || to = @request.auth.id",
    viewRule: "from = @request.auth.id || to = @request.auth.id",
    createRule: "@request.body.from = @request.auth.id && (@request.body.to.coach = @request.auth.id || @request.body.to = @request.auth.coach)",
    updateRule: "to = @request.auth.id && @request.body.text:isset = false && @request.body.image:isset = false && @request.body.from:isset = false && @request.body.to:isset = false",
    deleteRule: "from = @request.auth.id",
    fields: [
      ({ type: "relation", name: "from", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "relation", name: "to", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "text", name: "text", max: 4000 }),
      ({ type: "file", name: "image", maxSelect: 1, maxSize: 8000000, mimeTypes: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/gif"] }),
      ({ type: "bool", name: "read" }),
      ...ts(),
    ],
    indexes: ["CREATE INDEX idx_messages_pair ON messages (`from`, `to`, created)"],
  });
  app.save(messages);

  // ---- photos (coach's exercise photos) ----
  const photos = new Collection({
    type: "base", name: "photos",
    listRule: "coach = @request.auth.id || coach = @request.auth.coach",
    viewRule: "coach = @request.auth.id || coach = @request.auth.coach",
    createRule: '@request.auth.role = "coach" && @request.body.coach = @request.auth.id',
    updateRule: "coach = @request.auth.id && (@request.body.coach:isset = false || @request.body.coach = @request.auth.id)",
    deleteRule: "coach = @request.auth.id",
    fields: [
      ({ type: "relation", name: "coach", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "text", name: "name", max: 200 }),
      ({ type: "file", name: "image", maxSelect: 1, required: true, maxSize: 8000000, mimeTypes: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/gif"], thumbs: ["200x200"] }),
      ...ts(),
    ],
  });
  app.save(photos);

  // ---- templates (coach's ready-made programs) ----
  const templates = new Collection({
    type: "base", name: "templates",
    listRule: "coach = @request.auth.id", viewRule: "coach = @request.auth.id",
    createRule: '@request.auth.role = "coach" && @request.body.coach = @request.auth.id',
    updateRule: "coach = @request.auth.id && (@request.body.coach:isset = false || @request.body.coach = @request.auth.id)",
    deleteRule: "coach = @request.auth.id",
    fields: [
      ({ type: "relation", name: "coach", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true }),
      ({ type: "text", name: "title", max: 200 }),
      ({ type: "json", name: "data", maxSize: 2000000 }),
      ...ts(),
    ],
  });
  app.save(templates);
}, (app) => {
  for (const n of ["templates", "photos", "messages", "logs", "programs"]) {
    try { app.delete(app.findCollectionByNameOrId(n)); } catch (e) {}
  }
});
