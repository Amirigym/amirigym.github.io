/// <reference path="../pb_data/types.d.ts" />
// Phone notification subscriptions (one row per device).
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const c = new Collection({
    type: "base",
    name: "pushsubs",
    fields: [
      { type: "relation", name: "user", required: true, collectionId: users.id, maxSelect: 1, cascadeDelete: true },
      { type: "text", name: "endpoint", required: true, max: 2000 },
      { type: "json", name: "keys", required: true, maxSize: 2000 },
      { type: "text", name: "ua", max: 300 },
      { type: "autodate", name: "created", onCreate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_pushsubs_endpoint ON pushsubs (endpoint)"],
  });
  app.save(c);
  c.listRule = "user = @request.auth.id";
  c.viewRule = "user = @request.auth.id";
  c.createRule = "@request.auth.id != '' && @request.body.user = @request.auth.id";
  c.updateRule = null;
  c.deleteRule = "user = @request.auth.id";
  app.save(c);
}, (app) => {
  try { app.delete(app.findCollectionByNameOrId("pushsubs")); } catch (e) {}
});
