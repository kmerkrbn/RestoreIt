# RESTORE IT! Firestore Security Spec

## Data Invariants
1. Every document ID matches `^[a-zA-Z0-9_-]+$` and length `<= 128`.
2. Unauthenticated users cannot read or write `/rooms`, `/players`, or `/events`. Public leaderboard can be read by authenticated users only when querying bounded lists.
3. A room creator (`hostUid`) must equal `request.auth.uid`, and `hostUid` + `createdAt` are immutable on update.
4. A player document `/rooms/{roomId}/players/{playerId}` can only be written or deleted by `playerId == request.auth.uid`.
5. An event document `/rooms/{roomId}/events/{eventId}` can only be created by a user whose `actorUid == request.auth.uid` AND whose player record or parent room exists. Events are append-only (no client update).
6. A leaderboard document `/leaderboard/{userId}` can only be created/updated by `userId == request.auth.uid` with bounded numeric values (`score`, `completedContracts`, `prestige`).
7. All writes strictly check `hasOnly` allowlists, string sizes, enum allowlists, and server timestamps (`request.time`).
8. Once a room reaches `status == 'completed'`, no non-host or further progress mutations may reopen it.

## Dirty Dozen Payloads (Must All Yield PERMISSION_DENIED)
1. Shadow field injection on room create (`isAdmin: true`).
2. Spoofed `hostUid` on room create (`hostUid: "victim"`).
3. Client-forged `createdAt` timestamp instead of `request.time`.
4. Invalid `mapId: "hax_map"` on room create.
5. Overlong room ID (`"A".repeat(200)`) causing ID poisoning.
6. Modifying another user's player doc `/rooms/R1/players/otherUid`.
7. Updating `hostUid` on an existing room.
8. Updating a completed room back to `status: "open"`.
9. Creating a leaderboard entry for another `uid`.
10. Injecting negative or absurd `score: 999999999` in leaderboard.
11. Updating/tampering with an existing `/events/{eventId}` record.
12. Creating an event with `actorUid: "someoneElse"` or invalid `kind`.
