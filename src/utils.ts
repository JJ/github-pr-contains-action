const INVALID_REGEX_PREFIX = "Invalid regular expression for input «";
const INVALID_REGEX_MIDDLE = "»: «";
const INVALID_REGEX_SUFFIX = "» — ";

export function rexify(expression: string): RegExp {
  ["(", ")", "[", "]", "?", "+", "*"].forEach((s) => {
    expression = expression.replace(s, `\\${s}`);
  });
  return new RegExp(expression);
}

/**
 * Compiles a raw JavaScript regular expression without escaping metacharacters.
 */
export function compileRegex(pattern: string, inputName: string): RegExp {
  try {
    return new RegExp(pattern);
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${INVALID_REGEX_PREFIX}${inputName}${INVALID_REGEX_MIDDLE}${pattern}${INVALID_REGEX_SUFFIX}${detail}`
    );
  }
}

/**
 * Get the files changed in a PR
 * @param octokit - GitHub API client
 * @param owner - Repository owner
 * @param repo - Repository name
 * @param pull_number - Pull request number
 * @returns Promise<any[]> - Array of files changed in the PR
 */
export async function getFilesChanged(
  octokit: any,
  owner: string,
  repo: string,
  pull_number: number
): Promise<any[]> {
  const response = await octokit.rest.pulls.listFiles({
    owner,
    repo,
    pull_number,
  });
  
  return response.data;
}
