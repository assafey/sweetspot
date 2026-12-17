#!/usr/bin/env bash
# "Merge when green" for one pull request, used by the CI workflow (pull_request and review runs).
#   ./scripts/auto-merge.sh <pr-number> [tested-sha]
# Merges (squash) only when ALL hold, otherwise says why and exits 0:
#   - the PR is from this repository (forks: the owner merges), not a draft, not labelled no-auto-merge
#   - its author is the repository owner, OR the owner approved the PR's current head commit
#   - with REQUIRE_GATE=1 (review runs): the "CI gate" check is green on that commit
#   - if tested-sha is given (pull_request runs): the branch has not moved since that run started
# Needs GH_TOKEN and GITHUB_REPOSITORY (+ GITHUB_REPOSITORY_OWNER); uses only `gh api`.
set -eu
pr="$1"; tested="${2:-}"
repo="$GITHUB_REPOSITORY"; owner="${GITHUB_REPOSITORY_OWNER:-${repo%%/*}}"

info="$(gh api "repos/$repo/pulls/$pr" --jq '[.user.login,.head.sha,.head.repo.full_name,(.draft|tostring),.head.ref,.state,([.labels[].name]|join(","))]|@tsv')"
IFS=$'\t' read -r author head headrepo draft branch state labels <<<"$info"

[ "$state" = open ] || { echo "PR is $state: nothing to merge"; exit 0; }
[ "$headrepo" = "$repo" ] || { echo "pull request from a fork: the owner merges it"; exit 0; }
[ "$draft" != true ] || { echo "draft: not merging"; exit 0; }
case ",$labels," in *,no-auto-merge,*) echo "labelled no-auto-merge: not merging"; exit 0;; esac
if [ -n "$tested" ] && [ "$tested" != "$head" ]; then
  echo "the branch moved on since this run started: the newer run decides"; exit 0; fi

if [ "$author" != "$owner" ]; then
  # someone else's change waits for the owner's approval of exactly this commit
  approved="$(gh api "repos/$repo/pulls/$pr/reviews?per_page=100" \
    --jq "[.[]|select(.user.login==\"$owner\")]|last|select(.state==\"APPROVED\" and .commit_id==\"$head\")|.state")"
  if [ "$approved" != APPROVED ]; then
    echo "PR by $author: waiting for $owner's approval of $head"; exit 0; fi
  echo "PR by $author, approved by $owner"
else
  echo "PR by the owner ($owner)"
fi

if [ "${REQUIRE_GATE:-}" = 1 ]; then
  gate="$(gh api "repos/$repo/commits/$head/check-runs?per_page=100" \
    --jq '[.check_runs[]|select(.name=="CI gate")]|sort_by(.id)|last|.conclusion')"
  [ "$gate" = success ] || { echo "CI gate is '${gate:-missing}' on $head: not merging yet"; exit 0; }
fi

gh api -X PUT "repos/$repo/pulls/$pr/merge" -f merge_method=squash -f sha="$head" >/dev/null
echo "merged #$pr"
gh api -X DELETE "repos/$repo/git/refs/heads/$branch" >/dev/null 2>&1 || true
# a merge made with the built-in token does not start workflows: start the release on main
gh workflow run ci.yml --repo "$repo" --ref "$(gh api "repos/$repo" --jq .default_branch)"
