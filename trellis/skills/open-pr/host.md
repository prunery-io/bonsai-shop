# Which tool talks to this repo's host

Read the remote the branch pushes to: `git remote get-url` for the branch's own remote, or `origin`.

| The remote's host | Use | It's called |
|---|---|---|
| github.com, or a GitHub Enterprise host | `gh` | a pull request |
| gitlab.com, or a GitLab host with any name | `glab` | a merge request |
| bitbucket.org, Azure DevOps or anything else | the browser, unless this machine has a signed-in tool for it | a pull request |

A self-hosted name often doesn't say which it is. `gh auth status` and `glab auth status` list the hosts each is signed in to, so the one that knows the host is the one to use.

When the right tool isn't installed or isn't signed in, name it and the command that fixes that. Never sign in, install anything, or ask for a token.
