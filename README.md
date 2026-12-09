# Printables Thing Collector

Find and download printable 3D models from your filtered Printables results with this Firefox add-on. It is written in JavaScript, HTML, and JSON and has no compilation or dependency installation step.

## Package the extension

Run `./package.sh` from any directory to create `printables-thing-collector.xpi` beside the script. It uses Bash and an installed ZIP archiver (`zip`, `bsdtar`, or `7z`) to package the contents of `extension/` with `manifest.json` at the archive root. Use `--output-folder PATH` and `--output-name NAME` to choose another destination and filename; `-h` shows all options.

Use `./do-release-tag.sh v1.2.3` to create the annotated base tag `release-v1.2.3`. With no version, it creates a prerelease tag from the latest base tag and `git describe`, such as `release-v0.1.0-3-g1a2b3c4`. The worktree must be clean. Run `./do-push-tag.sh` to push the current branch and its annotated tags; the GitHub Actions workflow then validates and packages the add-on, creates a GitHub release with automatically generated notes, and marks describe-based tags as prereleases. Run either script with `--help` for details.

The workflow also runs on pushes to `main` and pull requests. It checks shell and JavaScript syntax, validates the manifest JSON, and builds and verifies the XPI archive.

## Screenshots

Click a preview to view the full-size screenshot.

| Popup | Options |
| --- | --- |
| <a href="img/popup.png"><img src="img/popup.png" alt="Add-on popup" width="320"></a> | <a href="img/options.png"><img src="img/options.png" alt="Options page" width="320"></a> |

## Load in Firefox

1. In Firefox, open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…** and select `extension/manifest.json` from this repository.
3. Configure Firefox to automatically save downloads, then set the download location to the directory that should contain `printables/` (for example, `~/Downloads`).
4. Open a Printables browse or search page, set the search and filters, then start the add-on from its toolbar button.

The add-on requests background model tabs, gathers cards from the results page, and scrolls immediately after opening a model tab so more lazy-loaded results can load while that model is processed. It waits the configured random delay before opening the next model. Firefox temporary add-ons are removed when the browser closes; a packaged `.xpi` can be signed for persistent installation. Packaging is just a ZIP with the extension files at its root, but Firefox normally requires signing for regular installation.

To install an unsigned XPI persistently for testing, use Firefox Developer Edition, Nightly, or ESR, set `xpinstall.signatures.required` to `false` in `about:config`, then install the XPI from `about:addons` using **Install Add-on From File…**. This preference is not honored by standard release builds. In particular, the standard Arch Linux `firefox` package enforces add-on signing, so the preference alone will not enable an unsigned XPI there. For regular Firefox, use an XPI signed by Mozilla through AMO's unlisted distribution option.

Open the add-on’s **Options** page to set the run target (1–10,000 models), number of bins (1–100), file size (1–100 MiB), destination subfolder, file types, result-card distance, and delay ranges. Defaults are 10 models in one bin, 5 MiB, a `printables` subfolder, 4–8 seconds between models, 8–16 seconds between bins, and 2–7 result cards between selected models. STL, 3MF, STEP/STP, FCStd, and OBJ are enabled by default. Files must be strictly smaller than the configured size limit. A bin break replaces the ordinary model delay at each bin boundary. The subfolder is relative to Firefox’s configured download location.

The options page shows how many models fall in each bin and estimates waiting time from the midpoint of each delay range. This estimate excludes model page loading and file transfer time.

The toolbar badge displays the remaining count while the run is active. Its tooltip includes a countdown and a shrinking ring shows the configured wait until the next model is opened. The popup shows run settings and estimates destination totals from Firefox download history. Successfully downloaded model IDs are stored locally, so future runs skip those models even if they have other files. The history is local to this Firefox profile.

The file list and download-link requests use Printables' GraphQL endpoint, which is an internal site interface and can change. Eligibility is determined from selected filename extensions and reported sizes. Image formats are excluded.

The toolbar icon uses the Printables mark from [selfh.st/icons](https://github.com/selfhst/icons), licensed CC BY 4.0; see [the icon attribution file](extension/icons/ATTRIBUTION.md).

## License

The project is licensed under the GNU General Public License, version 3 or later. See [LICENSE](LICENSE). The toolbar icon retains its separate CC BY 4.0 license and attribution.
