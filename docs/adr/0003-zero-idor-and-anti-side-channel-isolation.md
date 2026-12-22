# 0003 — Zero-IDOR Session Scoping and Anti-Side-Channel Isolation

Status: accepted

All participant routes derive identity solely from `session.participantId` (never from client-supplied user/assignment IDs), Giftee guesses are free-text rather than a friend-list picker, and presence/timing/courier-tracking signals are omitted.

## Considered Options

- **Strict session scoping + free-text guess + no presence metadata**: Prevents IDOR, blocks user/roster enumeration, and avoids leaking who is whose Secret Santa via `"last active"` timestamps, login timing, or raw tracking links.
- **Name dropdown for guesses + `"last active"` indicators**: Improves convenience slightly but reveals the participant roster and lets friends correlate message timestamps with someone logging in.

## Consequences

- Participant profile updates, gift status, clues, guesses, and Masked Thread endpoints accept no target user IDs.
- During `grand_reveal`, matching a Participant's free-text guess against `santaName` is displayed visually for fun rather than relying on exact ID comparison.
