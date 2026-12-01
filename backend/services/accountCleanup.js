const fs = require('node:fs/promises');

async function accountCleanupPlan(db, username) {
  const users=await db.prepare('SELECT id,username,role,accountStatus FROM users').all();
  const matches=users.filter(user=>user.username.toLowerCase()===username.toLowerCase());
  if(matches.length!==1 || matches[0].role!=='admin' || matches[0].accountStatus!=='active') throw new Error('PRIMARY_ADMIN_NOT_FOUND');
  const keeper=matches[0];
  const orders=await db.prepare('SELECT * FROM orders WHERE userId<>?').all(keeper.id);
  const products=(await db.prepare('SELECT COUNT(*) AS total FROM products WHERE createdBy<>? OR createdBy IS NULL').get(keeper.id)).total;
  return {keeper,users:users.filter(user=>user.id!==keeper.id),orders,products};
}
async function retainOnlyAccount(db, username, archiveFile) {
  const plan=await accountCleanupPlan(db,username);
  await fs.writeFile(archiveFile,JSON.stringify({archivedAt:new Date().toISOString(),reason:'User requested retaining only the primary account',...plan},null,2),{flag:'wx',mode:0o600});
  return db.transaction(async()=>{
    const current=await accountCleanupPlan(db,username);
    if(JSON.stringify(current.users.map(user=>user.id).sort())!==JSON.stringify(plan.users.map(user=>user.id).sort())) throw new Error('ACCOUNTS_CHANGED_RETRY');
    const keeper=plan.keeper.id;
    const before=await db.prepare('SELECT password,sessionVersion FROM users WHERE id=?').get(keeper);
    const linked=await db.prepare('SELECT COUNT(*) AS total FROM order_status_history h JOIN orders o ON o.id=h.orderId WHERE o.userId=? AND h.changedBy<>?').get(keeper,keeper);
    if(linked.total) throw new Error('PRIMARY_ORDER_HISTORY_REQUIRES_REVIEW');
    for(const order of current.orders) {
      const fulfillment=await db.prepare('SELECT sellerId,status FROM order_fulfillments WHERE orderId=?').all(order.id);
      const items=JSON.parse(order.items || '[]');
      for(const item of items) {
        const status=fulfillment.find(row=>row.sellerId===item.sellerId)?.status || order.status;
        if(['created','confirmed'].includes(status) && Number.isInteger(item.qty) && item.qty>0) await db.prepare('UPDATE products SET stock=stock+?, stockOrderId = NULL WHERE id=?').run(item.qty,item.productId || item.id);
      }
      const redemptions=await db.prepare('SELECT code FROM promo_redemptions WHERE orderId=?').all(order.id);
      for(const redemption of redemptions) await db.prepare('UPDATE promo_codes SET usedCount=MAX(0,usedCount-1) WHERE code=?').run(redemption.code);
      await db.prepare('DELETE FROM orders WHERE id=?').run(order.id);
    }
    await db.prepare('DELETE FROM promo_redemptions WHERE userId<>?').run(keeper);
    await db.prepare('UPDATE promo_codes SET active=0 WHERE ownerId IS NOT NULL AND ownerId<>?').run(keeper);
    await db.prepare("UPDATE products SET createdBy=?,seller=CASE WHEN id LIKE 'demo-%' THEN 'NaShary DEMO' ELSE ? END WHERE createdBy<>? OR createdBy IS NULL").run(keeper,plan.keeper.username,keeper);
    const removed=(await db.prepare('DELETE FROM users WHERE id<>?').run(keeper)).changes;
    const after=await db.prepare('SELECT password,sessionVersion FROM users WHERE id=?').get(keeper);
    if(JSON.stringify(before)!==JSON.stringify(after)) throw new Error('PRIMARY_ACCOUNT_CHANGED');
    if((await db.prepare('PRAGMA foreign_key_check').all()).length) throw new Error('FOREIGN_KEY_CHECK_FAILED');
    return {removedAccounts:removed,archivedOrders:current.orders.length,preservedProducts:(await db.prepare('SELECT COUNT(*) AS total FROM products').get()).total,remainingAccounts:(await db.prepare('SELECT COUNT(*) AS total FROM users').get()).total};
  }).immediate();
}
module.exports={accountCleanupPlan,retainOnlyAccount};
