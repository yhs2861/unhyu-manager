import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync('src/port/staffAlerts.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {reconcileStaffAlerts:r,acknowledgeStaffAlerts:a,staffAlertKey:k}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const old={uid:'one',role:'reader',name:'가상 기존 직원',access:'code'};
const fresh={uid:'two',role:'reader',name:'가상 신규 직원',access:'code'};
const pending={uid:'three',role:'pending',name:'가상 대기 직원'};
const admin={uid:'four',role:'admin',name:'가상 관리자'};
let state=r(null,[old,pending,admin]);assert.deepEqual(state.unread,[]);assert.deepEqual(state.seen,['code:one']);
state=r(state.seen,[old,fresh,pending,admin]);assert.deepEqual(state.unread,[fresh]);
assert.deepEqual(r(state.seen,[old,fresh]).unread,[fresh]); // reopen before confirmation
const confirmed=a(state.seen,state.unread);assert.deepEqual(r(confirmed,[old,fresh]).unread,[]);
const removed=r(confirmed,[old]);assert.deepEqual(r(removed.seen,[old,fresh]).unread,[fresh]);
assert.deepEqual(r(confirmed,[old,fresh,{...pending,role:'reader'}]).unread,[{...pending,role:'reader'}]);
assert.notEqual(k('admin-a'),k('admin-b'));
assert.deepEqual(r(['code:one'],[old,{...old,access:undefined}]).unread,[{...old,access:undefined}]);
assert.deepEqual(r([],[]),{seen:[],unread:[]});
console.log('Staff alerts: initial baseline, new grants, persistent unread, confirmation, regrant, roles, source and admin isolation.');
