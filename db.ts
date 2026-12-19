import mysql, { type RowDataPacket } from "mysql2/promise";
import { readFileSync } from "node:fs";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import argon from "argon2";
import type { FastifyInstance } from "fastify";
import { courseVersion, ranking, type State } from "./game.ts";
const e = process.env;
const pool = e.DB_HOST
  ? mysql.createPool({
      host: e.DB_HOST,
      port: Number(e.DB_PORT || 3306),
      database: e.DB_NAME,
      user: e.DB_USER,
      password: e.DB_PASSWORD,
      connectionLimit: 5,
      queueLimit: 50,
      ssl: {
        minVersion: "TLSv1.2",
        rejectUnauthorized: e.DB_TLS_REQUIRED_ONLY !== "1",
        verifyIdentity: e.DB_TLS_REQUIRED_ONLY !== "1",
        ca: e.DB_CA ? readFileSync(e.DB_CA) : undefined,
      },
    })
  : null;
async function rows(sql: string, args: any[] = []) {
  return (await pool!.execute<RowDataPacket[]>(sql, args))[0];
}
if (process.argv[2] === "migrate") {
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS lf_users(id INT PRIMARY KEY AUTO_INCREMENT,name VARCHAR(16) UNIQUE NOT NULL,hash VARCHAR(255) NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS lf_sessions(token CHAR(64) PRIMARY KEY,uid INT NOT NULL,expires DATETIME, FOREIGN KEY(uid) REFERENCES lf_users(id) ON DELETE CASCADE)`,
    `CREATE TABLE IF NOT EXISTS lf_results(race CHAR(36),uid INT NOT NULL,game VARCHAR(8),track INT,laps INT,chaos BOOLEAN,ticks INT,place INT,points INT,created TIMESTAMP DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(race,uid),FOREIGN KEY(uid) REFERENCES lf_users(id) ON DELETE CASCADE)`,
  ])
    await pool!.query(sql);
  const course = await rows(
    "SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='lf_results' AND column_name='course'",
  );
  if (!course.length) {
    try {
      await pool!.query(
        "ALTER TABLE lf_results ADD COLUMN course SMALLINT NOT NULL DEFAULT 1",
      );
    } catch (error) {
      if ((error as { code?: string }).code !== "ER_DUP_FIELDNAME") throw error;
    }
  }
  await pool!.end();
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function identity(token?: string) {
  if (token && pool)
    return (
      await rows(
        "SELECT id,name FROM lf_users JOIN lf_sessions ON uid=id WHERE token=? AND expires>NOW()",
        [digest(token)],
      )
    )[0];
}
export async function save(
  g: State,
  users: Map<string, number>,
  race = randomUUID(),
) {
  if (!pool || g.cup) return;
  const { game, track, laps, chaos } = g.cfg;
  for (const [i, c] of ranking(g).entries()) {
    const uid = users.get(c.id);
    if (!uid || (!c.finish && game === "kart")) continue;
    await rows(
      "INSERT INTO lf_results (race,uid,game,track,laps,chaos,ticks,place,points,course) VALUES (?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE race=race",
      [
        race,
        uid,
        game,
        track,
        laps,
        chaos,
        c.finish,
        i + 1,
        c.score,
        game === "kart" ? courseVersion : 1,
      ],
    );
  }
}
export function accounts(app: FastifyInstance, base: string) {
  app.get(base + "api/profile", async (req, res) => {
    res.header("Cache-Control", "private, no-store");
    const user = await identity(req.cookies.sid);
    if (!user) return { enabled: !!pool };
    const history = await rows(
      "SELECT * FROM lf_results WHERE uid=? ORDER BY created DESC LIMIT 10",
      [user.id],
    );
    const [stats] = await rows(
      "SELECT COUNT(*) races, SUM(place=1) wins, SUM(IF(game='kart',points,0)) stars FROM lf_results WHERE uid=?",
      [user.id],
    );
    return { user, history, stats };
  });
  app.get(base + "api/records", async () =>
    pool
      ? rows(
          `SELECT name,game,track,laps,chaos,ticks,points FROM (SELECT name,game,track,laps,chaos,ticks,points,ROW_NUMBER() OVER (PARTITION BY game,track,laps,chaos ORDER BY ticks,IF(game='kart',0,points) DESC,created,uid) AS position_no FROM lf_results JOIN lf_users ON uid=id WHERE game <> 'kart' OR course=?) ranked WHERE position_no=1`,
          [courseVersion],
        )
      : [],
  );
  app.post(
    base + "api/account",
    { config: { rateLimit: { max: 8, timeWindow: 60000 } } },
    async (req, res) => {
      if (!pool) return res.code(503).send({ error: "Accounts offline" });
      const { action, name, password } = (req.body ?? {}) as any,
        token = req.cookies.sid || "";
      if (action === "logout" || action === "delete") {
        if (action === "delete") {
          const user = await identity(token);
          if (user) await rows("DELETE FROM lf_users WHERE id=?", [user.id]);
        }
        await rows("DELETE FROM lf_sessions WHERE token=?", [digest(token)]);
        res.clearCookie("sid", { path: base });
        return { ok: true };
      }
      if (
        typeof name !== "string" ||
        !/^\w{3,16}$/.test(name) ||
        typeof password !== "string" ||
        password.length < 10 ||
        password.length > 128
      )
        return res.code(400).send({
          error:
            "Use 3–16 letters, numbers or underscores and 10–128 password characters.",
        });
      if (action === "register") {
        try {
          await rows("INSERT INTO lf_users(name,hash) VALUES(?,?)", [
            name,
            await argon.hash(password),
          ]);
        } catch (err: any) {
          if (err.code === "ER_DUP_ENTRY")
            return res.code(409).send({ error: "Name taken" });
          throw err;
        }
      }
      const [u] = await rows("SELECT * FROM lf_users WHERE name=?", [name]);
      if (!u || !(await argon.verify(u.hash, password)))
        return res.code(401).send({ error: "Invalid login" });
      const sid = randomBytes(32).toString("hex");
      await rows("DELETE FROM lf_sessions WHERE expires<NOW() OR token=?", [
        digest(token),
      ]);
      await rows(
        "INSERT INTO lf_sessions VALUES(?,?,DATE_ADD(NOW(),INTERVAL 30 DAY))",
        [digest(sid), u.id],
      );
      res.setCookie("sid", sid, {
        path: base,
        httpOnly: true,
        sameSite: "strict",
        secure: true,
        maxAge: 2592000,
      });
      return { ok: true };
    },
  );
}
