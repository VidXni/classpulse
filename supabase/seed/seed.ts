import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !serviceKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env");
}

const db = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ---------------------------------------------------------------------
// Fixed design of the synthetic data
// ---------------------------------------------------------------------
const SKILLS = ["self-control", "empathy", "focus", "teamwork", "resilience"];

type Role = "teacher" | "leader" | "admin";
type SchoolKey = "s1" | "s2";

interface UserSpec {
  key: string;
  email: string;
  name: string;
  role: Role;
  school: SchoolKey | null;
  passwordEnv: string;
}

const USERS: UserSpec[] = [
  { key: "teacherA", email: "teacher.a@example.com", name: "Teacher A", role: "teacher", school: "s1", passwordEnv: "TEACHER_A_PASSWORD" },
  { key: "teacherB", email: "teacher.b@example.com", name: "Teacher B", role: "teacher", school: "s1", passwordEnv: "TEACHER_B_PASSWORD" },
  { key: "teacherC", email: "teacher.c@example.com", name: "Teacher C", role: "teacher", school: "s2", passwordEnv: "TEACHER_C_PASSWORD" },
  { key: "leader1",  email: "leader.1@example.com",  name: "Leader 1",  role: "leader",  school: "s1", passwordEnv: "LEADER_1_PASSWORD" },
  { key: "leader2",  email: "leader.2@example.com",  name: "Leader 2",  role: "leader",  school: "s2", passwordEnv: "LEADER_2_PASSWORD" },
  { key: "admin",    email: "admin@example.com",     name: "Admin",     role: "admin",   school: null, passwordEnv: "ADMIN_PASSWORD" },
];

const SCHOOLS: Record<SchoolKey, string> = {
  s1: "Greenfield Primary",
  s2: "Lakeside Primary",
};

// class name -> school, teacher, number of students
const CLASSES = [
  { name: "4B", grade: 4, school: "s1" as SchoolKey, teacher: "teacherA", size: 24 },
  { name: "5C", grade: 5, school: "s1" as SchoolKey, teacher: "teacherB", size: 10 },
  { name: "6A", grade: 6, school: "s2" as SchoolKey, teacher: "teacherC", size: 12 },
];

// 4 weekly observations: index 0 = 3 weeks ago ... index 3 = today
const WEEKS = 4;

// Class 4B self-control: chosen so the class average is 307/96 = 3.198 -> 3.2,
// and only 4B-07 is below 2.5 over the last 2 weeks (average 1.5).
function selfControl4B(code: string): number[] {
  if (code === "4B-07") return [4, 3, 2, 1]; // falls three weeks in a row
  if (code === "4B-24") return [3, 3, 2, 3]; // last-2-week average exactly 2.5, NOT flagged
  return [3, 3, 3, 4];                        // the other 22 students
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
function check<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new Error(`${what} failed: ${res.error.message}`);
  return res.data as NonNullable<T>;
}

// Date n days before today, in UTC (Supabase's current_date is UTC)
function daysAgo(n: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - n));
  return d.toISOString().slice(0, 10);
}

function code(className: string, i: number): string {
  return `${className}-${String(i).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------
// 1. Users (Auth) -> profiles
// ---------------------------------------------------------------------
async function ensureUsers(): Promise<Record<string, string>> {
  const list = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (list.error) throw new Error(`listUsers failed: ${list.error.message}`);
  const existing = new Map(list.data.users.map((u) => [u.email?.toLowerCase(), u.id]));
  const ids: Record<string, string> = {};

  for (const u of USERS) {
    const password = Deno.env.get(u.passwordEnv);
    if (!password || password.length < 8) {
      throw new Error(`Set ${u.passwordEnv} in .env (at least 8 characters)`);
    }
    const found = existing.get(u.email);
    if (found) {
      const upd = await db.auth.admin.updateUserById(found, { password, email_confirm: true });
      if (upd.error) throw new Error(`update ${u.email} failed: ${upd.error.message}`);
      ids[u.key] = found;
      console.log(`  user exists, password reset: ${u.email}`);
    } else {
      const created = await db.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true, // no confirmation email
        user_metadata: { full_name: u.name },
      });
      if (created.error) throw new Error(`create ${u.email} failed: ${created.error.message}`);
      ids[u.key] = created.data.user.id;
      console.log(`  user created: ${u.email}`);
    }
  }
  return ids;
}

// ---------------------------------------------------------------------
// 2. Wipe school data (children first, because of foreign keys)
// ---------------------------------------------------------------------
async function wipe() {
  check(await db.from("observations").delete().not("id", "is", null), "wipe observations");
  check(await db.from("students").delete().not("id", "is", null), "wipe students");
  check(await db.from("class_teachers").delete().not("class_id", "is", null), "wipe class_teachers");
  check(await db.from("classes").delete().not("id", "is", null), "wipe classes");
  check(await db.from("schools").delete().not("id", "is", null), "wipe schools");
}

// ---------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------
console.log("1/6 users");
const userIds = await ensureUsers();

console.log("2/6 wiping old school data");
await wipe();

console.log("3/6 schools and profiles");
const schools = check(
  await db.from("schools")
    .insert(Object.values(SCHOOLS).map((name) => ({ name })))
    .select("id, name"),
  "insert schools",
);
const schoolId: Record<SchoolKey, string> = {
  s1: schools.find((s) => s.name === SCHOOLS.s1)!.id,
  s2: schools.find((s) => s.name === SCHOOLS.s2)!.id,
};

for (const u of USERS) {
  check(
    await db.from("profiles").upsert({
      id: userIds[u.key],
      full_name: u.name,
      role: u.role,
      school_id: u.school ? schoolId[u.school] : null,
      preferred_language: "en",
    }),
    `profile ${u.email}`,
  );
}

console.log("4/6 classes and teachers");
const classes = check(
  await db.from("classes")
    .insert(CLASSES.map((c) => ({ name: c.name, grade: c.grade, school_id: schoolId[c.school] })))
    .select("id, name"),
  "insert classes",
);
const classId: Record<string, string> = Object.fromEntries(classes.map((c) => [c.name, c.id]));

check(
  await db.from("class_teachers").insert(
    CLASSES.map((c) => ({ class_id: classId[c.name], teacher_id: userIds[c.teacher] })),
  ),
  "insert class_teachers",
);

console.log("5/6 students");
const studentRows = CLASSES.flatMap((c) =>
  Array.from({ length: c.size }, (_, i) => ({ class_id: classId[c.name], display_code: code(c.name, i + 1) }))
);
const students = check(
  await db.from("students").insert(studentRows).select("id, display_code"),
  "insert students",
);

console.log("6/6 observations");
const observations: {
  student_id: string;
  skill: string;
  score: number;
  noted_on: string;
  note: string | null;
}[] = [];

students
  .sort((a, b) => a.display_code.localeCompare(b.display_code))
  .forEach((s, i) => {
    const className = s.display_code.slice(0, 2);
    SKILLS.forEach((skill, k) => {
      for (let w = 0; w < WEEKS; w++) {
        let score: number;
        if (className === "5C") {
          score = 5; // distinctive: any leak of 5C data is obvious
        } else if (className === "4B" && skill === "self-control") {
          score = selfControl4B(s.display_code)[w];
        } else {
          score = 2 + ((i + w + k) % 3); // deterministic 2..4 pattern
        }
        observations.push({
          student_id: s.id,
          skill,
          score,
          noted_on: daysAgo((WEEKS - 1 - w) * 7),
          note: null,
        });
      }
    });
  });

for (let i = 0; i < observations.length; i += 500) {
  check(await db.from("observations").insert(observations.slice(i, i + 500)), "insert observations");
}
console.log(`  ${students.length} students, ${observations.length} observations`);

// ---------------------------------------------------------------------
// Self-check: the numbers the tests and evaluation depend on
// ---------------------------------------------------------------------
console.log("\nchecks");
let ok = true;
function expect(label: string, actual: unknown, expected: unknown) {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  if (!pass) ok = false;
  console.log(`  ${pass ? "PASS" : "FAIL"}  ${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

const summary = check(await db.rpc("class_summary", { p_class: "4B", p_weeks: 4 }), "class_summary");
const sc = (summary as { skill: string; avg_score: number }[]).find((r) => r.skill === "self-control");
expect("4B self-control average, 4 weeks", Number(sc?.avg_score), 3.2);

const flagged = check(
  await db.rpc("flag_students", { p_class: "4B", p_skill: "self-control", p_threshold: 2.5 }),
  "flag_students",
);
expect("4B flagged below 2.5", (flagged as { display_code: string }[]).map((r) => r.display_code), ["4B-07"]);

const progress = check(
  await db.rpc("student_progress", { p_code: "4B-07", p_skill: "self-control" }),
  "student_progress",
);
expect("4B-07 self-control scores", (progress as { score: number }[]).map((r) => r.score), [4, 3, 2, 1]);

console.log(ok ? "\nSeed complete: all checks passed." : "\nSeed finished but some checks FAILED.");
if (!ok) Deno.exit(1);