const test = require('node:test');
const assert = require('node:assert/strict');
test('auth submits current browser-filled values instead of stale controlled state',async()=>{
  const {authSubmission}=await import('../frontend/src/authSubmission.mjs');
  const actual=authSubmission(new Map([['username','  DemoUser  '],['password',' Actual-test-password ']]),{username:'old-user',password:'old-value',confirm:'confirmation'});
  assert.equal(actual.username,'DemoUser');assert.equal(actual.password,' Actual-test-password ');assert.equal(actual.confirm,'confirmation');
  assert.equal(authSubmission(new Map([['password','']]),{password:'old-value'}).password,'');
});
