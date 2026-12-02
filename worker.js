// Cloudflare Worker API for Krissel's Lost and Found Management (D1 backend)

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function pbkdf2(password, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256));
}
async function hashPassword(password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `${salt}:${await pbkdf2(password, salt)}`;
}
async function verifyPassword(password, stored) {
  const [salt, h] = stored.split(':');
  return (await pbkdf2(password, salt)) === h;
}

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    };
    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors } });
    const fail = (msg, status = 400) => json({ error: msg }, status);

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    const db = env.DB;
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const method = request.method;
    let body = {};
    if (method === 'POST') body = await request.json().catch(() => ({}));

    try {
      // ---------- Public: register / login ----------
      if (path === '/api/register' && method === 'POST') {
        const full_name = (body.full_name || '').trim();
        const contact_number = (body.contact_number || '').trim();
        const person_type = body.person_type;
        const username = (body.username || '').trim().toLowerCase();
        const password = body.password || '';
        if (!full_name || !contact_number || !username) return fail('Please fill in all fields.');
        if (!['Student', 'Teacher', 'Staff', 'Guest'].includes(person_type)) return fail('Invalid person type.');
        if (username.length < 3) return fail('Username must be at least 3 characters.');
        if (password.length < 6) return fail('Password must be at least 6 characters.');
        const taken = await db.prepare('SELECT 1 FROM account WHERE username = ?').bind(username).first();
        if (taken) return fail('That username is already taken.', 409);

        const p = await db
          .prepare('INSERT INTO person (full_name, contact_number, person_type) VALUES (?,?,?)')
          .bind(full_name, contact_number, person_type)
          .run();
        const person_id = p.meta.last_row_id;
        await db
          .prepare('INSERT INTO account (person_id, username, password_hash) VALUES (?,?,?)')
          .bind(person_id, username, await hashPassword(password))
          .run();
        return json({ ok: true, username }, 201);
      }

      if (path === '/api/login' && method === 'POST') {
        const username = (body.username || '').trim().toLowerCase();
        const acc = await db.prepare('SELECT * FROM account WHERE username = ?').bind(username).first();
        if (!acc || !(await verifyPassword(body.password || '', acc.password_hash)))
          return fail('Invalid username or password.', 401);
        const token = hex(crypto.getRandomValues(new Uint8Array(32)));
        await db.prepare('INSERT INTO session (token, person_id) VALUES (?,?)').bind(token, acc.person_id).run();
        return json({ token });
      }

      // ---------- Everything below requires a session ----------
      const auth = request.headers.get('Authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      const sess = token
        ? await db
            .prepare("SELECT person_id FROM session WHERE token = ? AND created_at > datetime('now','-7 days')")
            .bind(token)
            .first()
        : null;
      if (!sess) return fail('Not logged in.', 401);
      const me = sess.person_id;

      if (path === '/api/logout' && method === 'POST') {
        await db.prepare('DELETE FROM session WHERE token = ?').bind(token).run();
        return json({ ok: true });
      }

      if (path === '/api/me' && method === 'GET') {
        const p = await db.prepare('SELECT * FROM person WHERE person_id = ?').bind(me).first();
        return json({ ...p });
      }

      // ---------- Items ----------
      if (path === '/api/items' && method === 'GET') {
        const { results } = await db
          .prepare(
            `SELECT i.item_id, i.person_id, i.item_status, i.item_name, p.full_name AS person_name
             FROM item i JOIN person p ON p.person_id = i.person_id
             ORDER BY i.item_id DESC`
          )
          .all();
        return json(results);
      }

      if (path === '/api/items' && method === 'POST') {
        const name = (body.item_name || '').trim();
        if (!name) return fail('Item name is required.');
        if (!['Lost', 'Found'].includes(body.item_status)) return fail('Status must be Lost or Found.');
        const r = await db
          .prepare('INSERT INTO item (person_id, item_status, item_name) VALUES (?,?,?)')
          .bind(me, body.item_status, name)
          .run();
        return json({ item_id: r.meta.last_row_id }, 201);
      }

      let m = path.match(/^\/api\/items\/(\d+)(?:\/(claim|return))?$/);
      if (m) {
        const id = Number(m[1]);
        const action = m[2];
        const item = await db.prepare('SELECT * FROM item WHERE item_id = ?').bind(id).first();
        if (!item) return fail('Item not found.', 404);

        if (action === 'claim' && method === 'POST') {
          if (item.item_status !== 'Found') return fail('Only Found items can be claimed.');
          if (item.person_id === me) return fail('You cannot claim your own item.', 403);
          const today = new Date().toISOString().slice(0, 10);
          await db.batch([
            db.prepare('INSERT INTO claim (item_id, person_id, claim_date) VALUES (?,?,?)').bind(id, me, today),
            db.prepare("UPDATE item SET item_status = 'Claimed' WHERE item_id = ?").bind(id),
          ]);
          return json({ ok: true });
        }
        if (action === 'return' && method === 'POST') {
          if (item.person_id !== me) return fail('Only the reporter can mark this returned.', 403);
          if (item.item_status !== 'Claimed') return fail('Item is not in Claimed status.');
          await db.prepare("UPDATE item SET item_status = 'Returned' WHERE item_id = ?").bind(id).run();
          return json({ ok: true });
        }
        if (!action && method === 'DELETE') {
          if (item.person_id !== me) return fail('You can only delete your own items.', 403);
          await db.batch([
            db.prepare('DELETE FROM claim WHERE item_id = ?').bind(id),
            db.prepare('DELETE FROM item WHERE item_id = ?').bind(id),
          ]);
          return json({ ok: true });
        }
      }

      // ---------- Claims ----------
      if (path === '/api/claims' && method === 'GET') {
        const { results } = await db
          .prepare(
            `SELECT c.claim_id, c.item_id, c.person_id, c.claim_date,
                    i.item_name, p.full_name AS person_name
             FROM claim c
             LEFT JOIN item i ON i.item_id = c.item_id
             JOIN person p ON p.person_id = c.person_id
             ORDER BY c.claim_id DESC`
          )
          .all();
        return json(results);
      }

      // ---------- Database viewer (no passwords exposed) ----------
      m = path.match(/^\/api\/db\/(person|item|claim)$/);
      if (m && method === 'GET') {
        const { results } = await db.prepare(`SELECT * FROM ${m[1]}`).all();
        return json(results);
      }

      return fail('Not found.', 404);
    } catch (err) {
      return fail('Server error: ' + err.message, 500);
    }
  },
};
