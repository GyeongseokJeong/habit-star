// Only trust GitHub's workflow event and the live PR from this repository.
// Do not run scripts, actions, or dependencies from the source PR here.
import assert from "node:assert/strict";
import { readFileSync, appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const repo = "GyeongseokJeong/habit-star";
const owner = "GyeongseokJeong";
const sha = /^[0-9a-f]{40}$/;
export async function qaSource(run, get) {
  assert.equal(run.conclusion, "success");
  assert.equal(run.path, ".github/workflows/android-poc.yml");
  assert.equal(run.head_repository?.full_name, repo);
  assert.equal(run.actor?.login, owner);
  assert.equal(run.triggering_actor?.login, owner);
  assert.ok(Number.isSafeInteger(run.run_number) && run.run_number > 0);
  assert.match(run.head_sha, sha);
  if (run.event === "workflow_dispatch") {
    assert.equal(run.head_branch, "main");
    assert.equal((await get("commits/main")).sha, run.head_sha, "Stale main run");
    return run.head_sha;
  }
  assert.equal(run.event, "pull_request");
  assert.equal(run.pull_requests.length, 1);
  const number = run.pull_requests[0].number;
  assert.ok(Number.isSafeInteger(number) && number > 0);
  const pr = await get("pulls/" + number);
  assert.equal(pr.state, "open");
  assert.equal(pr.user.login, owner);
  assert.equal(pr.head.repo.full_name, repo);
  assert.equal(pr.base.repo.full_name, repo);
  assert.equal(pr.base.ref, "main");
  assert.equal(pr.head.sha, run.head_sha, "Superseded PR");
  assert.match(pr.merge_commit_sha, sha, "Missing tested merge");
  return pr.merge_commit_sha;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {workflow_run: run} = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const expected = await qaSource(run, async path => {
    const response = await fetch("https://api.github.com/repos/" + repo + "/" + path, {
      headers: {Authorization: "Bearer " + process.env.GH_TOKEN}, redirect: "error",
    });
    if (!response.ok) throw Error("Unable to verify current GitHub source: " + response.status);
    return response.json();
  });
  appendFileSync(process.env.GITHUB_ENV, "EXPECTED_SHA=" + expected + "\nQA_CODE=" + run.run_number + "\n");
}
