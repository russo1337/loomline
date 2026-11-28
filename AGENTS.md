# Repository workflow

- Create and switch to a new branch before making the first change for each task. Keep subsequent edits for that task on its branch.
- Use Conventional Commits for every commit. Write the subject as `type(scope): description` or `type: description`, for example `feat(projects): show recently opened files`.

## GitHub reviews

Submit Codex agent reviews as the dedicated GitHub App. Use a trusted checkout of `tools/review-bot.mjs`. Run `node tools/review-bot.mjs status` to verify the installation. Submit with `node tools/review-bot.mjs review PR_NUMBER < review.json`, using GitHub's pull request review payload with the reviewed head SHA in `commit_id`. If bot authentication fails, keep the review local and report the setup issue. Never fall back to the user's GitHub CLI account for reviews.

For initial setup, run `node tools/review-bot.mjs setup`, confirm creation on GitHub, and install the app on **Only select repositories → loomline**. The helper stores the signing key in the local user's private configuration directory. Keep it out of repository files, chat, and CI logs.
