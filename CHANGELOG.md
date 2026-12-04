# Changelog

## 1.0.0 — Initial public release

Consolidates the earlier private Pear Music Dial development builds into Pear MasterHUB Integration. Preserves the native plugin ID and existing action IDs for migration.

- Circular and square now-playing displays; custom ring colors; blank online title; dial-only offline Look fallback.
- Configurable dial and LCD controls, rotary seeking and Windows per-app volume/mute; API-specific transport.
- Public/unlisted playlist lookup, built-in metadata retrieval, manual IDs, randomized first track, concurrent confirmed queueing and independent LCD status updates.
- Both playlist modes support 1, 2, 4, 8, 10 and 12 concurrent requests. Values greater than 12 are clamped to 12. Use 1 for exact original order, subject to player queue behavior.
- No fixed playlist-size cap; completion display lasts three seconds; now-playing artwork is not interrupted by queue operations.
- Release-specific queue and display simulation tests pass. Live player, Windows audio and hardware behavior depend on environment; prior development builds were tested by the maintainer.
