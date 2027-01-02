import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync('src/port/accessCode.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {generateAccessCode,normalizeAccessCode,validAccessCode,accessCodeProof}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const values=Array.from({length:100},generateAccessCode);
assert.equal(new Set(values).size,100);
assert(values.every(v=>/^[A-HJ-NP-Z2-9]{5}(?:-[A-HJ-NP-Z2-9]{5}){3}$/.test(v)));
assert(values.every(validAccessCode));
const code=values[0],proof=await accessCodeProof(code);
assert.match(proof,/^[a-f0-9]{64}$/);
assert.equal(await accessCodeProof(normalizeAccessCode(code).toLowerCase()),proof);
assert.equal(await accessCodeProof(code.replaceAll('-',' ')),proof);
assert.notEqual(await accessCodeProof(values[1]),proof);
assert.equal(validAccessCode('1234'),false);
await assert.rejects(accessCodeProof('1234'),/20자리/);
console.log('Staff invitation: 100-bit random codes, normalized input, SHA-256 proof, no fixed client-side secret.');

const {validStaffName,normalizeStaffName}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
assert.equal(validStaffName(''),false);
assert.equal(validStaffName('   '),false);
assert.equal(validStaffName('123456'),false);
assert.equal(validStaffName('테스트 직원'),true);
assert.equal(validStaffName('양 희수'),true);
assert.equal(validStaffName('Jane Doe'),true);
assert.equal(normalizeStaffName('  테스트   직원 '),'테스트 직원');
console.log('Required display-name validation passed.');

const loginScreen=readFileSync('src/port/StaffAccess.tsx','utf8');assert.ok(loginScreen.includes('직원 접속코드는 관리자 양희수에게 문의해 주세요.'));assert.ok(loginScreen.includes('aria-describedby="port-staff-code-help"'));
