#!/bin/sh
#
# Vercel's Ignored Build Step, wired up as "ignoreCommand" in vercel.json.
#
# THE EXIT CODES ARE INVERTED from what you would guess:
#
#     exit 0  ->  skip the build
#     exit 1  ->  build
#
# So every failure path below exits 1. Getting this backwards does not
# produce an error — it quietly stops the site deploying, and the only
# sign is deployments reading "skipped".
#
# What it does: skips the build when a push changed nothing but
# documentation. Keep the pattern in step with paths-ignore in
# .github/workflows/ci.yml.

set -u

# What to compare against.
#
# On main, HEAD^ is the previous state of the branch, so the merge's own
# diff is the right question. On a branch, HEAD^ would see only the last
# commit — a branch that changes code and then fixes a typo in the README
# would wrongly skip — so compare against where it left main.
if [ "${VERCEL_GIT_COMMIT_REF:-}" = "main" ]; then
	base=$(git rev-parse HEAD^ 2>/dev/null) || exit 1
else
	base=$(git merge-base origin/main HEAD 2>/dev/null) \
		|| base=$(git rev-parse HEAD^ 2>/dev/null) \
		|| exit 1
fi

changed=$(git diff --name-only "$base" HEAD 2>/dev/null) || exit 1

# No answer is not the same as "nothing changed": a shallow clone that
# cannot see the base lands here. Build.
[ -n "$changed" ] || exit 1

# Anything that is not documentation means build.
if printf '%s\n' "$changed" | grep -qvE '(\.md$|^src/fonts/[^/]*\.txt$)'; then
	exit 1
fi

echo "Only documentation changed since $base — skipping the build."
exit 0
