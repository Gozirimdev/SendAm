// One small demo ledger, locked per transaction so multiple server processes
// cannot overwrite balances or apply the same idempotency key twice.
const createPostgresStore = (pool) => {
  let initialized;
  const initialize = () => {
    if (!initialized) initialized = (async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('sendam-demo-ledger-init'))");
        await client.query(`CREATE TABLE IF NOT EXISTS sendam_demo_ledger (
          id integer PRIMARY KEY CHECK (id = 1),
          state jsonb NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now()
        )`);
        await client.query(`INSERT INTO sendam_demo_ledger (id, state)
          VALUES (1, '{"wallets":[],"transactions":[]}'::jsonb)
          ON CONFLICT (id) DO NOTHING`);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally { client.release(); }
    })().catch((error) => { initialized = undefined; throw error; });
    return initialized;
  };

  const read = async () => {
    await initialize();
    const result = await pool.query('SELECT state FROM sendam_demo_ledger WHERE id = 1');
    return result.rows[0].state;
  };

  const mutate = async (callback) => {
    await initialize();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT state FROM sendam_demo_ledger WHERE id = 1 FOR UPDATE');
      const state = rows[0].state;
      const result = await callback(state);
      await client.query('UPDATE sendam_demo_ledger SET state = $1::jsonb, updated_at = now() WHERE id = 1', [JSON.stringify(state)]);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  };
  return { read, mutate };
};

module.exports = { createPostgresStore };
