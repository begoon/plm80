# Releasing plm80

The compiler is published to npm as
[plm80](https://www.npmjs.com/package/plm80) by the **publish** workflow
(`.github/workflows/publish.yml`), with npm trusted publishing and a
provenance statement. No npm token is involved. Replace `X.Y.Z` with the new
version.

The browser playground is not part of the npm package. GitHub Pages serves it
from `docs/`: run `just build-playground` and commit `docs/playground.js`.

## 1. Prepare the release

1. `just bump` runs the tests and sets the next patch version in
   `package.json` (`just bump minor` or `just bump major` for the others).
2. Commit as `chore(release): X.Y.Z` and get it onto `main`.

## 2. Tag

From a clean `main` that matches `origin/main`:

```sh
git checkout main && git pull --ff-only
just tag                 # pushes vX.Y.Z
```

The tag starts the workflow:

1. `check` fails unless the tag is `v` plus the version in `package.json`
   and the tagged commit is on `main`, then runs the tests.
2. `npm` builds `dist/`, compiles a small program with it under Node, and
   publishes. A version that is already on npm counts as done, so a failed
   run can be re-run.

A version on npm cannot be replaced. To withdraw one, deprecate it
(`npm deprecate plm80@X.Y.Z "<reason>"`) and release a fixed version.

## If publishing fails

**E403 or E404 before uploading**: the trusted publisher on npmjs.com must
name repository `begoon/plm80`, workflow `publish.yml` and environment
`npm`. Check it with `npm trust list plm80`. Do not add an npm token instead.

## One-time setup

1. The workflow uses the GitHub environment `npm`, which GitHub creates on
   the first run. Add required reviewers to it to gate publishing.
2. Add the trusted publisher (needs `npm login` and your one-time
   password):

   ```sh
   npm trust github plm80 --file publish.yml \
     --repository begoon/plm80 --environment npm --allow-publish
   ```

   npm drops the setting unless a publish succeeds within 2 days, so add it
   just before the first release.

3. Optionally, set the package on npmjs.com to disallow publishing with
   tokens.
