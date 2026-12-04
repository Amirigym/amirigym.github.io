/// <reference path="../pb_data/types.d.ts" />
// WhatsApp-style chat: reply, edit, reactions.
migrate((app) => {
  const m = app.findCollectionByNameOrId("messages");
  if (!m.fields.getByName("reply")) m.fields.add(new TextField({ name: "reply", max: 20 }));
  if (!m.fields.getByName("edited")) m.fields.add(new BoolField({ name: "edited" }));
  if (!m.fields.getByName("reacts")) m.fields.add(new JSONField({ name: "reacts", maxSize: 2000 }));
  const fixed = "@request.body.image:isset = false && @request.body.audio:isset = false && @request.body.from:isset = false && @request.body.to:isset = false && @request.body.reply:isset = false";
  // receiver: can mark read and react.  sender: can edit text and react.
  m.updateRule = `(to = @request.auth.id && ${fixed} && @request.body.text:isset = false && @request.body.edited:isset = false) || (from = @request.auth.id && ${fixed} && @request.body.read:isset = false)`;
  app.save(m);
}, (app) => {});
