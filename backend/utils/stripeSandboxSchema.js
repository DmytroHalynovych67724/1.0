function migrateStripeSandbox(database) {
  return database.exec(`
    CREATE TABLE IF NOT EXISTS stripe_sandbox_payments (
      orderId TEXT PRIMARY KEY NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      checkoutId TEXT UNIQUE NOT NULL,
      checkoutUrl TEXT NOT NULL,
      totalCents INTEGER NOT NULL CHECK (totalCents > 0),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'failed', 'paid')),
      paymentIntentId TEXT
    );
    CREATE TABLE IF NOT EXISTS stripe_sandbox_events (
      id TEXT PRIMARY KEY NOT NULL,
      checkoutId TEXT NOT NULL REFERENCES stripe_sandbox_payments(checkoutId) ON DELETE CASCADE,
      type TEXT NOT NULL,
      receivedAt INTEGER NOT NULL
    );
  `);
}

module.exports = { migrateStripeSandbox };
