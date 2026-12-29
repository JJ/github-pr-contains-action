import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { jest } from "@jest/globals";

// main.ts calls getOctokit(token) and then octokit.rest.pulls.listFiles/get.
// Mocking the whole module (rather than hitting the network) lets us feed it
// a canned PR/files-changed response.
const listFiles: jest.Mock<() => Promise<any>> = jest.fn();
const getPull: jest.Mock<() => Promise<any>> = jest.fn();
const fakeContext: any = {};

jest.unstable_mockModule("@actions/github", () => ({
  context: fakeContext,
  getOctokit: () => ({
    rest: {
      pulls: {
        listFiles,
        get: getPull,
      },
    },
  }),
}));

const { context } = await import("@actions/github");
const { run } = await import("../src/main");

describe("run", () => {
  // @actions/core caches the resolved summary file path for the lifetime of the process,
  // so every test must use the same underlying file.
  const summaryDir = fs.mkdtempSync(path.join(os.tmpdir(), "job-summary-"));
  const summaryFilePath = path.join(summaryDir, "summary.md");

  beforeAll(() => {
    process.env.GITHUB_STEP_SUMMARY = summaryFilePath;
    process.env["INPUT_GITHUB-TOKEN"] = "fake-token";
  });

  afterAll(() => {
    delete process.env.GITHUB_STEP_SUMMARY;
    delete process.env["INPUT_GITHUB-TOKEN"];
    fs.rmSync(summaryDir, { recursive: true, force: true });
  });

  const EVENT_PULL_REQUEST = "pull_request";
  const USER_LOGIN = "someone";
  const USER_TYPE = "User";
  const REPO_OWNER = "some-owner";
  const REPO_NAME = "some-repo";
  const PR_NUMBER = 42;
  const EMPTY_VALUE = "";
  const FLAG_TRUE = "true";
  const FLAG_FALSE = "false";
  const OVERALL_PASSED = "Overall status: **✅ Passed**";
  const OVERALL_FAILED = "Overall status: **❌ Failed**";
  const TICKET_REGEX = "^[A-Z]+-\\d+\\b";
  const FORBIDDEN_WIP_REGEX = "\\bWIP\\b";
  const INVALID_REGEX = "[unclosed";
  const BODY_CONTAINS_LITERAL = "[x]";
  const BODY_MATCHING_TEXT = "ABC-123 [x] Ready for review";
  const BODY_NON_MATCHING_TEXT = "abc-123 WIP";
  const DIFF_MATCHES_REGEX = "export\\s+const\\s+\\w+\\s*=";
  const DIFF_FORBIDDEN_REGEX = "console\\.log\\(";
  const SAMPLE_DIFF_PASS = [
    "diff --git a/src/a.ts b/src/a.ts",
    "index 1111111..2222222 100644",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -0,0 +1 @@",
    "+export const answer = 42;",
  ].join("\n");
  const SAMPLE_DIFF_FAIL = [
    "diff --git a/src/a.ts b/src/a.ts",
    "index 1111111..2222222 100644",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -0,0 +1 @@",
    "+console.log(42);",
  ].join("\n");
  const CHECK_BODY_MATCHES = "PR body matches";
  const CHECK_BODY_DOES_NOT_MATCH = "PR body does not match";
  const CHECK_DIFF_MATCHES = "Diff matches";
  const CHECK_DIFF_DOES_NOT_MATCH = "Diff does not match";
  const CHECK_PR_BODY = "PR body";
  const CHECK_PR_BODY_CONTAINS = "PR body contains";
  const CHECK_UNEXPECTED_ERROR = "Unexpected error";

  beforeEach(() => {
    fs.writeFileSync(summaryFilePath, EMPTY_VALUE);
    process.env.INPUT_WAIVEDUSERS = EMPTY_VALUE;
    delete process.env.INPUT_FILESCHANGED;
    delete process.env.INPUT_ALLOWEMPTY;
    delete process.env.INPUT_BODYCONTAINS;
    delete process.env.INPUT_BODYDOESNOTCONTAIN;
    delete process.env.INPUT_BODYMATCHES;
    delete process.env.INPUT_BODYDOESNOTMATCH;
    delete process.env.INPUT_DIFFCONTAINS;
    delete process.env.INPUT_DIFFDOESNOTCONTAIN;
    delete process.env.INPUT_DIFFMATCHES;
    delete process.env.INPUT_DIFFDOESNOTMATCH;
    process.exitCode = undefined;
    context.eventName = EVENT_PULL_REQUEST;
    context.payload = {};
    listFiles.mockReset();
    getPull.mockReset();
    // core.info/warning/debug all write through process.stdout - silence the
    // GitHub Actions command output these tests intentionally trigger.
    jest.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("writes a job summary explaining the run was skipped for a non pull-request event", async () => {
    context.eventName = "push";
    context.payload = { sender: { login: "someone", type: "User" } };

    await run();

    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain("Event type");
    expect(content).toContain("is not a pull request");
    expect(content).toContain("Overall status: **✅ Passed**");
  });

  it("writes a job summary explaining the run was skipped for a waived user", async () => {
    process.env.INPUT_WAIVEDUSERS = "somebot";
    context.eventName = "pull_request";
    context.payload = { sender: { login: "somebot", type: "Bot" } };

    await run();

    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain("Waived user");
    expect(content).toContain("«somebot» is a waived user");
    expect(content).toContain("Overall status: **✅ Passed**");
  });

  it("fails when the PR changes more files than the allowed exact count", async () => {
    const TOO_MANY_FILES = 300;
    process.env.INPUT_FILESCHANGED = "2";
    context.eventName = "pull_request";
    context.payload = {
      sender: { login: "someone", type: "User" },
      repository: { owner: { login: "some-owner" }, name: "some-repo" },
      pull_request: { number: 42, body: "a body" },
    };
    // Mock a PR that touches far more files than allowed.
    getPull.mockResolvedValue({ data: "" });
    listFiles.mockResolvedValue({
      data: Array.from({ length: TOO_MANY_FILES }, (_, i) => ({ filename: `file${i}.js` })),
    });

    await run();

    expect(listFiles).toHaveBeenCalledWith({
      owner: "some-owner",
      repo: "some-repo",
      pull_number: 42,
    });
    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain("Files changed");
    expect(content).toContain(`You should change exactly ${TOO_MANY_FILES} file(s)`);
    expect(content).toContain("Overall status: **❌ Failed**");
  });

  it("passes bodyMatches, bodyDoesNotMatch, and bodyContains together", async () => {
    process.env.INPUT_BODYCONTAINS = BODY_CONTAINS_LITERAL;
    process.env.INPUT_BODYMATCHES = TICKET_REGEX;
    process.env.INPUT_BODYDOESNOTMATCH = FORBIDDEN_WIP_REGEX;
    context.eventName = EVENT_PULL_REQUEST;
    context.payload = {
      sender: { login: USER_LOGIN, type: USER_TYPE },
      repository: { owner: { login: REPO_OWNER }, name: REPO_NAME },
      pull_request: { number: PR_NUMBER, body: BODY_MATCHING_TEXT },
    };

    await run();

    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain(CHECK_PR_BODY_CONTAINS);
    expect(content).toContain(CHECK_BODY_MATCHES);
    expect(content).toContain(CHECK_BODY_DOES_NOT_MATCH);
    expect(content).toContain(OVERALL_PASSED);
  });

  it("fails when bodyMatches does not match or bodyDoesNotMatch matches", async () => {
    process.env.INPUT_BODYMATCHES = TICKET_REGEX;
    process.env.INPUT_BODYDOESNOTMATCH = FORBIDDEN_WIP_REGEX;
    context.eventName = EVENT_PULL_REQUEST;
    context.payload = {
      sender: { login: USER_LOGIN, type: USER_TYPE },
      repository: { owner: { login: REPO_OWNER }, name: REPO_NAME },
      pull_request: { number: PR_NUMBER, body: BODY_NON_MATCHING_TEXT },
    };

    await run();

    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain(CHECK_BODY_MATCHES);
    expect(content).toContain(CHECK_BODY_DOES_NOT_MATCH);
    expect(content).toContain(OVERALL_FAILED);
  });

  it("skips regex body checks on empty body when allowEmpty is true and fails when false", async () => {
    process.env.INPUT_BODYMATCHES = TICKET_REGEX;
    process.env.INPUT_ALLOWEMPTY = FLAG_TRUE;
    context.eventName = EVENT_PULL_REQUEST;
    context.payload = {
      sender: { login: USER_LOGIN, type: USER_TYPE },
      repository: { owner: { login: REPO_OWNER }, name: REPO_NAME },
      pull_request: { number: PR_NUMBER, body: EMPTY_VALUE },
    };

    await run();

    const skippedContent = fs.readFileSync(summaryFilePath, "utf8");
    expect(skippedContent).toContain(CHECK_PR_BODY);
    expect(skippedContent).toContain(OVERALL_PASSED);

    fs.writeFileSync(summaryFilePath, EMPTY_VALUE);
    process.env.INPUT_ALLOWEMPTY = FLAG_FALSE;

    await run();

    const failedContent = fs.readFileSync(summaryFilePath, "utf8");
    expect(failedContent).toContain(CHECK_PR_BODY);
    expect(failedContent).toContain(OVERALL_FAILED);
  });

  it("passes diffMatches and diffDoesNotMatch and emits diff output", async () => {
    process.env.INPUT_DIFFMATCHES = DIFF_MATCHES_REGEX;
    process.env.INPUT_DIFFDOESNOTMATCH = DIFF_FORBIDDEN_REGEX;
    context.eventName = EVENT_PULL_REQUEST;
    context.payload = {
      sender: { login: USER_LOGIN, type: USER_TYPE },
      repository: { owner: { login: REPO_OWNER }, name: REPO_NAME },
      pull_request: { number: PR_NUMBER, body: BODY_MATCHING_TEXT },
    };
    getPull.mockResolvedValue({ data: SAMPLE_DIFF_PASS });

    await run();

    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain(CHECK_DIFF_MATCHES);
    expect(content).toContain(CHECK_DIFF_DOES_NOT_MATCH);
    expect(content).toContain(OVERALL_PASSED);
  });

  it("fails diffMatches and diffDoesNotMatch on non-conforming diff", async () => {
    process.env.INPUT_DIFFMATCHES = DIFF_MATCHES_REGEX;
    process.env.INPUT_DIFFDOESNOTMATCH = DIFF_FORBIDDEN_REGEX;
    context.eventName = EVENT_PULL_REQUEST;
    context.payload = {
      sender: { login: USER_LOGIN, type: USER_TYPE },
      repository: { owner: { login: REPO_OWNER }, name: REPO_NAME },
      pull_request: { number: PR_NUMBER, body: BODY_MATCHING_TEXT },
    };
    getPull.mockResolvedValue({ data: SAMPLE_DIFF_FAIL });

    await run();

    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain(CHECK_DIFF_MATCHES);
    expect(content).toContain(CHECK_DIFF_DOES_NOT_MATCH);
    expect(content).toContain(OVERALL_FAILED);
  });

  it("fails with an informative error when a regex input is invalid", async () => {
    process.env.INPUT_BODYMATCHES = INVALID_REGEX;
    context.eventName = EVENT_PULL_REQUEST;
    context.payload = {
      sender: { login: USER_LOGIN, type: USER_TYPE },
      repository: { owner: { login: REPO_OWNER }, name: REPO_NAME },
      pull_request: { number: PR_NUMBER, body: BODY_MATCHING_TEXT },
    };

    await run();

    const content = fs.readFileSync(summaryFilePath, "utf8");
    expect(content).toContain(CHECK_UNEXPECTED_ERROR);
    expect(content).toContain("bodyMatches");
    expect(content).toContain(INVALID_REGEX);
    expect(content).toContain(OVERALL_FAILED);
  });
});
