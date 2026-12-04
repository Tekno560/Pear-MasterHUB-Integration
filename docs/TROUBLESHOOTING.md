# Troubleshooting

## Plugin does not appear or start

- Verify Node.js with `node -v` in a new terminal. Version 22+ is required. Restart HubDeck fully after installation to refresh PATH.
- Check that the folder is `%APPDATA%\dev.hubdeck.app\plugins\com.local.pear-dial` and directly contains `manifest.json`, `plugin.js`, `playlist.js`, `audio.js`, and `audio-session.ps1`.
- Do not keep a backup in the plugins folder; duplicate manifests may conflict. The plugin is native HubDeck, not a `.streamDeckPlugin` package.

## No artwork or playback

Play a song in Pear, then visit `http://127.0.0.1:26538/api/v1/song` in your browser. It should return JSON with the song title, artwork URL and playback position. If it returns 401, check API authorization. If refused, enable API Server and check the port. Use the same port in every HubDeck action. Keep the server on loopback.

You can test API-specific play/pause with:

```powershell
curl.exe -X POST http://127.0.0.1:26538/api/v1/toggle-play
```

The circular dial restores its saved HubDeck Look when Pear is unavailable. If artwork is missing but the ring works, check internet connectivity and the song's artwork URL. Change the page or restart HubDeck if the action picker or display appears stale.

## Volume does not change

Play a song first to create the audio session. Open Windows Volume Mixer; the Pear/YouTube Music app slider should change while rotating a volume-bound knob. The global Windows volume and Pear's internal slider should not change. If auto-detection fails, set **Windows audio process** to the exact executable name from Task Manager → Details (for example, `Pear Desktop.exe` or `YouTube Music.exe`). This is a per-binding setting. The helper does not fall back to changing master volume.

## Playlist loading is slow, stuck or incomplete

See [Playlist guide](PLAYLISTS.md). Reduce concurrency, verify the playlist URL, or use manual IDs. A confirmed count may lag slightly behind Pear's display. Large lists still require individual track insertions. Do not immediately retry an incomplete playlist; inspect the queue first.

## Report a problem

Include Windows, HubDeck, Pear and plugin versions; the control/action used; the concurrency preset for playlist issues; expected versus actual behavior; and a sanitized excerpt of HubDeck's diagnostic log. The native plugin logs under `Pear MasterHUB Integration`. Redact tokens and playlist URLs/IDs if they are personal. Open an issue in this repository after publishing; upstream Pear or HubDeck bugs should be reported to the corresponding project.
