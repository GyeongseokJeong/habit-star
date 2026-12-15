import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReceipt } from "./receipt.mjs";
import { qaSource } from "./qa-source.mjs";
import { playVersion, readAndroidVersion } from "../android-release-version.mjs";
import { fileURLToPath } from "node:url";

const owner = {login:"GyeongseokJeong"};
const repo = {full_name:"GyeongseokJeong/habit-star"};
const run = {
  event:"pull_request", conclusion:"success", path:".github/workflows/android-poc.yml",
  head_repository:repo, actor:owner, triggering_actor:owner, run_number:465,
  head_sha:"a".repeat(40), pull_requests:[{number:1}],
};
const pr = {user:owner, state:"open", base:{ref:"main", repo}, head:{sha:run.head_sha, repo}, merge_commit_sha:"b".repeat(40)};
test("QA signer uses live tested merge or current manual main and rejects untrusted sources", async () => {
  const get = async () => pr;
  assert.equal(await qaSource(run,get), pr.merge_commit_sha);
  const main = {...run,event:"workflow_dispatch",head_branch:"main"};
  assert.equal(await qaSource(main,async () => ({sha:run.head_sha})), run.head_sha);
  await assert.rejects(qaSource(main,async () => ({sha:"c".repeat(40)})));
  for (const patch of [{path:"other.yml"},{conclusion:"failure"},{event:"push"},{actor:{login:"fork"}},
    {triggering_actor:{login:"fork"}},{head_repository:{full_name:"other/fork"}},{pull_requests:[]},
    {pull_requests:[{number:1},{number:2}]},{run_number:0}])
    await assert.rejects(qaSource({...run,...patch},get));
  for (const patch of [{state:"closed"},{user:{login:"fork"}},{head:{repo,sha:"c".repeat(40)}},
    {base:{ref:"other",repo}},{head:{repo:{full_name:"other/fork"},sha:run.head_sha}},{merge_commit_sha:null}])
    await assert.rejects(qaSource(run,async () => ({...pr,...patch})));
});

test("only Play requests change production version, independent of QA and retries", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const base = {code:9,name:"0.1.8"};
  assert.deepEqual(playVersion(base,"1"),{code:10,name:"0.1.9"});
  assert.deepEqual(playVersion(base,"2","1.0.0"),{code:11,name:"1.0.0"});
  assert.deepEqual(playVersion(base,"1","","14"),{code:15,name:"0.1.14"});
  for (const value of ["", "8", "abc", "2100000000"]) assert.throws(()=>playVersion(base,"1","",value));
  for (const seq of ["","0","01","-1","2100000000"]) assert.throws(()=>playVersion(base,seq));
  assert.throws(()=>playVersion(base,"1","invalid"));
  const original = readAndroidVersion(root);
  const env = process.env;
  try {
    process.env = {...env,BYEOLHARU_ANDROID_RELEASE:"1",BYEOLHARU_PLAY_SEQUENCE:"7"};
    assert.deepEqual(readAndroidVersion(root),playVersion(original,"7"));
    process.env.BYEOLHARU_ANDROID_QA="1";
    assert.throws(()=>readAndroidVersion(root));
  } finally {process.env=env;}
});

test("signed receipt binds the AAB to the tested main and never claims Play publication",()=>{
  const info = {applicationId:"app.byeolharu.android",variant:"release",version:"0.1.9",versionCode:10,sourceSha:"a".repeat(40)};
  const env = {GITHUB_SHA:info.sourceSha,PLAY_MAX_VERSION_CODE:"9",GITHUB_RUN_ID:"501",GITHUB_RUN_ATTEMPT:"1"};
  const hash = "b".repeat(64), pin="c".repeat(64);
  const result=buildReceipt(info,env,hash,pin);
  assert.equal(result.playUpload,"unconfirmed");
  assert.equal(result.signedSha256,hash);
  assert.equal(result.uploadCertificateSha256,pin);
  for(const bad of [{sourceSha:"f".repeat(40)},{versionCode:9},{variant:"debug"},{applicationId:"app.byeolharu.android.qa"}])
    assert.throws(()=>buildReceipt({...info,...bad},env,hash,pin));
  assert.throws(()=>buildReceipt(info,env,"broken",pin));
  assert.throws(()=>buildReceipt(info,{...env,PLAY_MAX_VERSION_CODE:""},hash,pin));
});
