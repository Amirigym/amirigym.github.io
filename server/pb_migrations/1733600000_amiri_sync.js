/// <reference path="../pb_data/types.d.ts" />
// Personal key for automatic watch sync (iPhone Shortcuts → /api/amiri/health-sync). Hidden from the API.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  if (!users.fields.getByName("synckey")) users.fields.add(new TextField({ name: "synckey", hidden: true, max: 64 }));
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  const f = users.fields.getByName("synckey"); if (f) { users.fields.removeById(f.id); app.save(users); }
});
