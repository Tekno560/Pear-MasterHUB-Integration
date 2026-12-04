# Playlists and tracks

Assign **Start / Queue Playlist** to an LCD key, or select the corresponding press action on Circular/Square Now Playing or Custom Music Button. Enter a YouTube or YouTube Music playlist ID or full URL. Public and unlisted playlists are supported where metadata can be retrieved. Private or login-only lists may require manual video IDs.

| Setting | Behavior |
| --- | --- |
| Playlist URL or ID | Example: `https://music.youtube.com/playlist?list=YOUR_PLAYLIST_ID` |
| Optional video IDs | Paste video IDs or supported watch URLs separated by spaces, commas or newlines; overrides automatic lookup |
| Queue behavior | Play now starts the first resolved track and fills the remaining queue; Append to queue adds without interrupting existing playback (starts playback if queue is empty) |
| Playlist play order | Original playlist order or Randomize every time; randomization happens before first-track selection and is independent of Pear's global shuffle setting |
| Simultaneous queue requests | 1, 2, 4, 8, 10, 12; defaults to 4 |

Start with 4–8 requests. On the maintainer's MasterHUB, 16 or more requests caused lag and diminishing returns, so the public release caps this setting at 12. A value of 1 is the safest option. Original-order loading uses the same concurrent path as randomized loading; parallel replies may arrive out of order. Use 1 if exact original order matters, and avoid changing tracks while the queue is loading.

The plugin resolves the complete list before queueing. A short (60-second) cache avoids repeated lookups, but **Randomize every time** reshuffles even a cached list. The plugin has no fixed song-count or pagination cap. YouTube and Pear may still impose queue limits, unavailable-track restrictions or throttling. The first song can start while the remainder is loading. The plugin does not clear the existing queue, change Pear's global shuffle setting, or navigate to a playlist page; it uses individual queue entries because the Pear API targeted by this release lacks direct playlist playback.

Dedicated playlist buttons display confirmed counts, not just submitted requests. Completion remains for three seconds; failures remain longer for diagnosis. The dial and square now-playing display continue showing the current song during loading.

## Playlist metadata lookup

The plugin retrieves playlist metadata directly from YouTube, then tries YouTube Music if the first lookup fails. It follows continuation pages to retrieve the complete playlist. No extra metadata utility or download tool is required.

If automatic lookup fails, paste manual video IDs into **Optional video IDs** to bypass lookup. Do not make an unlisted playlist public solely to fix a lookup failure. Automatic retrieval depends on the service's public metadata being available.

## Single tracks

Assign **Start / Queue Track**, enter a YouTube video ID or watch URL, and select Play now or Append. Single-track requests use the existing individual track API path; a Requested message acknowledges the command rather than guaranteeing playback.

## Failure handling

If the button shows Check queue or an error, inspect the actual queue and HubDeck diagnostics before retrying. Some submitted requests may have completed after a timeout; automatic blind retries could create duplicates. Queue progress is observed using confirmed video-ID occurrences. Avoid overlapping playlist operations or external queue edits during loading. A new playlist press is ignored while another playlist operation is active on the same API port.

Upstream context: [Pear playlist playback feature request](https://github.com/pear-devs/pear-desktop/issues/4399), [direct playback API proposal](https://github.com/pear-devs/pear-desktop/pull/4505).
