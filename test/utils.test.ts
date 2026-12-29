import { rexify, compileRegex, getFilesChanged } from "../src/utils";
import { jest } from "@jest/globals";

const INPUT_BODY_MATCHES = "bodyMatches";
const VALID_REGEX_METACHARS = "^[A-Z]+-\\d+\\s+(foo|bar)?$";
const MATCHING_TICKET_TEXT = "PROJ-42 foo";
const NON_MATCHING_TICKET_TEXT = "proj-42 foo";
const MULTILINE_PATTERN = "start[\\s\\S]+end";
const MULTILINE_TEXT = "start\nmiddle\nend";
const INVALID_REGEX_PATTERN = "[unclosed";

describe("Regex creator", () => {
  it("Should create single-string regexes", () => {
    const re1: RegExp = rexify("foo");
    expect("foobar").toMatch(re1);
  });

  it("Should create multi-string regexes", () => {
    const re1: RegExp = rexify("foo|bar|baz");
    expect("foobar").toMatch(re1);
    expect("1234").not.toMatch(re1);
  });

  it("Should prep for regex with square brackets", () => {
    const re1: RegExp = rexify("[x]");
    expect(" [x] ").toMatch(re1);
    expect("x").not.toMatch(re1);
  });
  it("Should prep for regex with quantifiers", () => {
    const re1: RegExp = rexify("question?");
    expect("Is this a question?").toMatch(re1);
    expect("question").not.toMatch(re1);
  });
});

describe("Raw regex compiler", () => {
  it("Should compile real regex metacharacters without escaping", () => {
    const compiled: RegExp = compileRegex(VALID_REGEX_METACHARS, INPUT_BODY_MATCHES);
    expect(MATCHING_TICKET_TEXT).toMatch(compiled);
    expect(NON_MATCHING_TICKET_TEXT).not.toMatch(compiled);
  });

  it("Should support multiline patterns via [\\s\\S]", () => {
    const compiled: RegExp = compileRegex(MULTILINE_PATTERN, INPUT_BODY_MATCHES);
    expect(MULTILINE_TEXT).toMatch(compiled);
  });

  it("Should throw an error naming the input and pattern when regex is invalid", () => {
    expect(() => compileRegex(INVALID_REGEX_PATTERN, INPUT_BODY_MATCHES)).toThrow(
      INPUT_BODY_MATCHES
    );
    expect(() => compileRegex(INVALID_REGEX_PATTERN, INPUT_BODY_MATCHES)).toThrow(
      INVALID_REGEX_PATTERN
    );
  });
});

describe("Get files changed", () => {
  it("Should return array of files changed", async () => {
    const mockOctokit = {
      rest: {
        pulls: {
          listFiles: jest.fn().mockResolvedValue({
            data: [
              { filename: "file1.ts" },
              { filename: "file2.ts" },
              { filename: "file3.ts" }
            ]
          })
        }
      }
    };

    const result = await getFilesChanged(mockOctokit, "owner", "repo", 123);
    expect(result).toHaveLength(3);
    expect(result[0].filename).toBe("file1.ts");
    expect(mockOctokit.rest.pulls.listFiles).toHaveBeenCalledWith({
      owner: "owner",
      repo: "repo",
      pull_number: 123
    });
  });

  it("Should return different file arrays", async () => {
    const mockOctokit = {
      rest: {
        pulls: {
          listFiles: jest.fn().mockResolvedValue({
            data: [
              { filename: "file1.ts" },
              { filename: "file2.ts" },
              { filename: "file3.ts" },
              { filename: "file4.ts" },
              { filename: "file5.ts" }
            ]
          })
        }
      }
    };

    const result = await getFilesChanged(mockOctokit, "owner", "repo", 456);
    expect(result).toHaveLength(5);
    expect(result[4].filename).toBe("file5.ts");
  });
});