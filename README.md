# GrooveSketch MIDI — User Guide

[![CI](https://github.com/goodtimetribe/groovesketch-midi/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/goodtimetribe/groovesketch-midi/actions/workflows/ci.yml)

GrooveSketch MIDI is a browser-based workspace for creating, shaping, and
playing multi-track MIDI sketches. Generate bass, chords, melody, pads, and
drums; audition ideas with browser sounds or route them to MIDI devices; then
export a sketch for a DAW or compatible hardware.

## What you can do

- Start with a generated musical idea and shape it with track actions,
  patterns, and variations.
- Work with sections, keys, scales, styles, progressions, and reproducible
  seeds.
- Preview parts together, change playback routing, and export MIDI.
- Save and reload generation packages or share a sketch with a share code.

## Download and run

Download the archive for your computer from the
[latest GitHub Release](https://github.com/goodtimetribe/groovesketch-midi/releases/latest).
Choose the **x64** build for most Intel/AMD computers, or **arm64** for Apple
silicon Macs and ARM64 Linux systems. Extract the entire archive, keep its
files together, and run the included launcher:

| Platform | Launcher |
| --- | --- |
| Windows x64 | `Start GrooveSketch.cmd` |
| macOS x64 / arm64 | `Start GrooveSketch.command` |
| Linux x64 / arm64 | `Start GrooveSketch.sh` |

The launcher starts the app on `http://127.0.0.1:5080`, opens that address in
your browser, and prints the address if opening the browser is not possible.
Keep the launcher terminal/window open while using GrooveSketch. Close it when
finished. No .NET SDK/runtime, Node.js, installation, or compilation is
required; the archive contains the frontend and a self-contained API.

On Windows, SmartScreen may show **Windows protected your PC** the first time.
Choose **More info**, then **Run anyway**. On macOS, the unsigned launcher and
application may be blocked after download. Control-click the launcher, choose
**Open**, and approve it in the dialog. If needed, allow it under **System
Settings → Privacy & Security**, or remove the download quarantine in Terminal:

```sh
xattr -dr com.apple.quarantine "/path/to/extracted/GrooveSketch" \
  "/path/to/extracted/Start GrooveSketch.command"
chmod +x "/path/to/extracted/Start GrooveSketch.command"
```

On Linux, run `chmod +x "Start GrooveSketch.sh" GrooveSketch` if the extraction
tool did not preserve executable permissions, then start the launcher.
Use the `SHA256SUMS` file on the release to verify downloaded archives.

## Developer quick start

Run the app locally. You will need the .NET 10 SDK, Node.js with npm, and a
modern browser.

1. In a terminal at the repository root, start the API:

   ```sh
   dotnet run --project src/GrooveSketch.Api
   ```

2. In a second terminal, install the Web app dependencies and start it:

   ```sh
   cd src/GrooveSketch.Web
   npm ci
   npm run dev
   ```

3. Open the local URL printed by Vite (usually `http://127.0.0.1:5173`).
   Choose a key, scale, style, tempo, and progression if you want to change
   the initial settings. Select a drum pattern, choose **Generate Sketch**, and
   press **Play** to hear the result.

For example, try **Pop** with **Major**, or **Acid** with **Minor**. The app
starts with a randomized configuration and seed; keep the seed and settings to
recreate an idea. A selected drum pattern is needed for **Generate Sketch**.

To reproduce a distributable package locally, install .NET 10, Node.js 22+,
and PowerShell 7+, then run:

```sh
pwsh ./scripts/package-release.ps1 -Version 0.4.0 -Runtime linux-x64
```

Use `-AllSupported` instead of `-Runtime` to build Windows x64, macOS x64 and
arm64, and Linux x64 and arm64. Each archive is verified for its launcher,
self-contained executable, licenses, and built frontend. Add `-SmokeTest` when
the selected runtime matches the current computer to start the packaged app and
check both the health endpoint and UI.

## Maintainer releases

Releases are created automatically by
[`.github/workflows/release.yml`](.github/workflows/release.yml) when a
semantic-version tag is pushed:

1. Update `main`, verify the intended commit is tested, and select a version
   that has never been tagged or released.
2. From the clean checkout, run `git tag -a v1.2.3 -m "GrooveSketch MIDI v1.2.3"`
   and `git push origin v1.2.3`.
3. Monitor **Actions → Release**. The workflow validates the tagged commit,
   builds all supported self-contained archives with
   `scripts/package-release.ps1`, validates `SHA256SUMS`, and creates or updates
   the matching GitHub Release.

Only `vMAJOR.MINOR.PATCH` and `vMAJOR.MINOR.PATCH-prerelease` tags trigger a
valid release; the workflow rejects other `v*` names. Do not move, replace, or
force-push an existing tag. A rerun updates a mutable release with the same tag;
if the repository makes releases immutable, a complete existing release is
verified as a no-op, while an incomplete immutable release fails with a precise
error and requires a new version. Release notes are generated from the
workflow's standard end-user instructions and identify the tagged commit.

## Shape, route, and export

Use the piano roll to inspect the tracks and the creative controls to replace
content, apply a pattern, or create a variation. Choose a logical role before
an action; changing a track's playback destination does not change its role or
the generated notes.

To audition with external gear or a virtual MIDI port, connect the device,
refresh the available devices, grant MIDI permission, and select an output and
channel for each track. Device routing controls playback only. Routing profiles
can save your local output and channel choices in the browser.

Choose the export that fits your workflow:

- **Download Bass MIDI** for bass alone.
- **Download Bass + Chords MIDI** for those two parts in one file.
- **Circuit Tracks Drum MIDI** for the selected drum pattern.
- **Download All Tracks MIDI (Circuit Tracks)** for the current preview tracks
  in one multitrack file.

MIDI exports contain notes and channel assignments, not a physical device
selection. The All Tracks export uses Circuit Tracks track/channel conventions;
see the [routing and MIDI design](docs/midi-routing-design.md) for details.

## Licensing

This project is offered under [GPL-3.0-only](LICENSE) or a separate written
commercial license from Joshua Kersey / GoodTimeTribe. See
[LICENSING.md](LICENSING.md) for the licensing options, contribution policy, and
commercial-license contact requirement.

## Developer documentation

- [SDK Quickstart](docs/sdk-quickstart.md) — consume `GrooveSketch.Core` from
  an independent .NET application.
- [Programmer's Guide](docs/programmers-guide.md) — architecture, project
  structure, build and test instructions, generation domains, API, and extension
  guidance.
- [MIDI routing design](docs/midi-routing-design.md) — logical roles, routing,
  compatibility, and export behavior.
