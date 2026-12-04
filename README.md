# Pear MasterHUB Integration

A native [HubDeck](https://github.com/Przemotar/hubdeck) plugin for controlling [Pear Desktop](https://github.com/pear-devs/pear-desktop) from the Cooler Master MasterHUB on Windows. It is an independent, community-made integration, not an official Cooler Master, HubDeck, Pear, or YouTube product. Really was just made for myself since the features I wanted either didn't exist or work properly. Note that the vast majority of coding was done with AI. I've been using it with no issues so far though. 

**Version 1.0.0** · Windows · Node.js 22+ · No npm dependencies

## Features

- Circular now-playing artwork and a configurable playback progress ring on the MasterHUB dial, including custom RGB hex colors.
- Configurable dial press and rotation: play/pause, track changes, seeking, volume, playlists, and more.
- Square now-playing artwork and dedicated LCD-key controls for playback, shuffle, repeat, restart, app volume, mute, tracks and playlists.
- Knobs and rollers for volume, track navigation or seeking; faders for absolute app volume.
- Windows Core Audio session volume controls target Pear without changing Windows master volume or Pear's internal volume slider.
- Playback commands go directly to Pear's local API, not global media shortcuts.
- Playlist lookup, randomized playback (including the first track), early playback, concurrent queue insertion and confirmed progress on dedicated LCD keys.
- Dial artwork remains visible while loading playlists. When Pear is offline or no song is loaded, the dial restores its saved HubDeck Look; regular keys retain their normal appearance.
- Debounced pause indicator, silent seek ring updates, and a three-second playlist completion message.

## Requirements

| Component | Requirement |
| --- | --- |
| Hardware | Cooler Master MasterHUB; LCD keys, dial, knobs, rollers and faders are supported where present |
| OS | Windows 10/11; Windows PowerShell 5.1 and Core Audio |
| Hub software | [HubDeck](https://github.com/Przemotar/hubdeck/releases/latest), with native plugin support |
| Music player | [Pear Desktop](https://github.com/pear-devs/pear-desktop/releases/latest), with API Server plugin enabled |
| Runtime | [Node.js](https://nodejs.org/en/download) 22 or newer, on PATH |

The integration was developed against Pear Desktop's 3.12.1 API and iteratively tested by the project maintainer on a MasterHUB. Newer upstream versions can change behavior. macOS and Linux audio-session control are not supported.

## Installation

1. Install HubDeck, Pear Desktop and Node.js. In a new PowerShell window, run `node -v` and verify that the major version is at least 22. Optional Node.js build tools are not needed.
2. Configure Pear Desktop: **Plugins → API Server [Beta] → Enable**. Set hostname to `127.0.0.1`, port to `26538`, authorization to **No authorization**, and HTTPS off. Disable Auth Proxy Adapter if it interferes. Keep the API bound to loopback; do not expose it to the network.
3. Download the installation ZIP from [Releases](https://github.com/Tekno560/Pear-MasterHUB-Integration/releases) once published, or use the `com.local.pear-dial` folder from this repository.
4. Quit HubDeck completely, including from the system tray. Open `%APPDATA%\dev.hubdeck.app\plugins` using Win+R (create the directory if needed).
5. Copy the entire `com.local.pear-dial` folder into that directory. `manifest.json` must be directly inside that folder, not another nested ZIP directory.
6. Launch Pear Desktop, play a song, then reopen HubDeck. Find **Pear MasterHUB Integration** in the action picker.

For upgrades, back up the old plugin directory **outside** HubDeck's plugins directory and replace it with the new folder while HubDeck is closed. The internal ID `com.local.pear-dial` is intentionally unchanged from development builds to preserve existing bindings. Legacy concurrency values above 12 are clamped to 12. The public version number is reset to 1.0.0.

## Quick configuration

### Circular dial

Assign **Circular Now Playing** to the dial. Set `Dial press` to Play / Pause and `Dial rotation` to Volume, Track switching, or Seek. If your version of HubDeck provides a separate Turn binding, assign **Music Rotation** to Turn and configure it there instead. Do not duplicate the turn binding. Hold/double-press gestures can use individual actions where HubDeck exposes them.

Recommended setup:

| Setting | Value |
| --- | --- |
| Track text | None |
| Progress ring | Custom color (or a preset) |
| Custom ring color | `#1ED760`, or any 3- or 6-digit hex color |
| Dial press | Play / Pause |
| Dial rotation | Pear volume |
| Volume step | 5 percentage points |
| Seek step | 10 seconds (when rotation is Seek) |

Choose **Look** in HubDeck to configure what appears on the dial when no song is available. Volume adjustments give short feedback, while seeking moves the ring without a seconds overlay. A track transition does not immediately show a pause symbol.

### LCD keys and other modules

| Action | Input | Function |
| --- | --- | --- |
| Circular Now Playing | Dial press/turn | Artwork, ring and configurable controls |
| Square Now Playing | LCD press | Artwork, horizontal progress and configurable press |
| Custom Music Button | Press | Select a command and optional custom label |
| Play / Pause, Play, Pause | Press | Pear-specific playback |
| Next Track, Previous Track, Restart Track | Press | Track navigation |
| Pear Volume Up, Down, Set Volume, Mute | Press | Windows app-session audio |
| Shuffle, Repeat | Press | Player shuffle and repeat |
| Start / Queue Playlist, Start / Queue Track | Press | Play now or append |
| Music Rotation | Turn | Relative volume, track navigation or seeking |
| Pear Volume Fader | Slide | Absolute Windows app volume 0–100% |

See [the playlist guide](docs/PLAYLISTS.md) for queue behavior, concurrency presets, troubleshooting and manual video IDs. See [Troubleshooting](docs/TROUBLESHOOTING.md) if the player or a control does not respond.

## Privacy and security

- Local playback requests are sent to `127.0.0.1` on the configured API port. The plugin assumes Pear's local no-authorization mode; do not expose this port outside your computer.
- The native plugin requests network and audio permissions. It downloads current album artwork and retrieves public playlist metadata, including unlisted playlists for which the ID is supplied. It does not request your Google password or read browser cookies. It does not download songs.
- Windows per-app volume is handled through a local PowerShell worker with embedded C# using Core Audio. It runs without administrator rights and does not alter system execution policy.
- No dependencies are automatically installed. Playlist lookup uses built-in public metadata retrieval; no external metadata utility is required. Network services have their own policies and limits.
- Do not post private or unlisted playlist links, access tokens, or other personal information in bug reports.

## Development and testing

The native manifest and plugin sources are in `com.local.pear-dial/`. Node.js 22+ supplies the built-in WebSocket and fetch APIs. No build step is required. Run:

```sh
node tests/queue.cjs
node tests/playlist.cjs
```

Optional simulated HubDeck host / display test (Python 3 with `websockets` installed):

```sh
python -m pip install websockets
python tests/display.py
```

The 1.0.0 queue simulation checks all six speed presets in both original-order and randomized modes, 140 tracks per test, exact confirmed counts, early playback and legacy-value clamping. The playlist lookup simulation covers manual IDs, public metadata pagination, host fallback and error reporting. The display test covers quiet dial playback, progress, three-second completion, offline Look restoration and reconnect. These simulations are not proof of correctness on every Windows device or for every live YouTube playlist. See [CHANGELOG.md](CHANGELOG.md) for the release summary.

## Credits

- [Tekno560](https://github.com/Tekno560) — project direction, feature design, hardware testing and feedback; implementation developed with assistance from OpenAI ChatGPT.
- [Przemotar / HubDeck](https://github.com/Przemotar/hubdeck) — native plugin protocol and MasterHUB support; see [plugin documentation](https://github.com/Przemotar/hubdeck/blob/main/docs/PLUGINS.md).
- [th-ch, pear-devs and Pear Desktop contributors](https://github.com/pear-devs/pear-desktop) — the music player and API Server.
- [tuat-yate / ytm-desktop-controller](https://github.com/tuat-yate/ytm-desktop-controller) — inspiration for the original integration investigation; this is an independent native HubDeck implementation, not a fork of that plugin.
- [Microsoft Core Audio](https://learn.microsoft.com/en-us/windows/win32/api/audioclient/nn-audioclient-isimpleaudiovolume) — Windows audio-session APIs.
- Cooler Master and YouTube — their respective hardware and music service. All trademarks belong to their respective owners.

This project's original code is released under the [MIT license](LICENSE). Upstream software retains its own licenses and is not bundled here. No album artwork is distributed with the project.
