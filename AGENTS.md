# Working on Local Fun

**New T3 Code thread?** Start with [the T3 playbook](docs/T3.md). It covers quick local edits, picking up an open PR, obtaining a phone preview, and checking what actually shipped. Verify branch, worktree, PR number and SHA before changing anything. Treat credentials and the shared HP checkout as shared resources; never switch accounts to approve your own work.

Read `CONTRIBUTING.md` and check open issues and PRs before editing. Start an isolated branch/worktree from current origin/main for each issue. Respect concurrent changes. Never push directly to main or deploy a working tree. Link the issue, share tests and remaining gaps, and require an independent review of the final revision. Resolve blockers and rerun checks after changes. Keep gameplay features and smooth, non-blocky visuals unless a reviewed issue explicitly changes them. Test both phone orientations, LAN and online when relevant.

Use only your assigned test slot. Never copy production data or secrets, reset another PR's slot, or run unapproved load tests. Do not execute code from forks on the server. Only the owner approves production and permission changes. A merge closes the coding task; verify release identity and live behavior before stating it shipped. Clean up completed leases and worktrees after preserving outstanding work.
