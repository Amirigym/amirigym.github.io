/// <reference path="../pb_data/types.d.ts" />

// Keep the admin (superuser) account in sync with the PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD env variables.
onBootstrap((e) => {
  e.next();
  const email = ($os.getenv("PB_ADMIN_EMAIL") || "").trim();
  const pass = $os.getenv("PB_ADMIN_PASSWORD") || "";
  if (!email || pass.length < 8) return;
  try {
    const col = e.app.findCollectionByNameOrId("_superusers");
    let rec;
    try { rec = e.app.findAuthRecordByEmail("_superusers", email); } catch (x) { rec = new Record(col); rec.set("email", email); }
    rec.setPassword(pass);
    e.app.save(rec);
  } catch (err) {
    console.log("superuser sync failed:", err);
  }
});

// Is there a coach yet? (first-run setup screen)
routerAdd("GET", "/api/amiri/status", (e) => {
  let hasCoach = false;
  try { e.app.findFirstRecordByFilter("users", "role = 'coach'"); hasCoach = true; } catch (x) {}
  return e.json(200, { hasCoach: hasCoach, v: 1 });
});

// Who may create accounts:
//  - nobody logged in: only the very first coach (setup)
//  - a coach: trainees that belong to that coach
onRecordCreateRequest((e) => {
  const auth = e.auth;
  const r = e.record;
  if (e.hasSuperuserAuth()) return e.next();
  if (!auth) {
    let hasCoach = false;
    try { e.app.findFirstRecordByFilter("users", "role = 'coach'"); hasCoach = true; } catch (x) {}
    if (hasCoach || r.get("role") !== "coach") throw new ForbiddenError("ثبت‌نام آزاد نیست.");
    r.set("coach", "");
  } else if (auth.get("role") === "coach" && auth.collection().name === "users") {
    r.set("role", "trainee");
    r.set("coach", auth.id);
  } else {
    throw new ForbiddenError("اجازه‌ی ساخت حساب نداری.");
  }
  r.set("username", String(r.get("username") || "").toLowerCase().trim());
  e.next();
}, "users");

// Nobody can change their own role or coach through the API.
onRecordUpdateRequest((e) => {
  if (e.hasSuperuserAuth()) return e.next();
  const orig = e.record.original();
  e.record.set("role", orig.get("role"));
  e.record.set("coach", orig.get("coach"));
  if (e.record.get("username")) e.record.set("username", String(e.record.get("username")).toLowerCase().trim());
  e.next();
}, "users");
