# Secret Santa Portal

Private friends Secret Santa exchange portal where each participant signs in with a normalized 10-digit phone number and password, completes a gift profile, receives one confidential Giftee assignment when the Organizer draws, exchanges masked messages and clues, and optionally guesses their Secret Santa before a final reveal.

## Language

### People & Roles

**Participant**:
A friend enrolled in the exchange with a unique normalized phone number, credentials, and a gift profile.
_Avoid_: User, member, player, account

**Organizer**:
The host who operates the isolated admin portal to onboard participants, manage exclusions, trigger phases, and handle emergencies.
_Avoid_: Superuser, moderator, host-user

**Secret Santa**:
A Participant in their role as gift-giver to one assigned Participant.
_Avoid_: Giver, sender, buyer

**Giftee**:
A Participant in their role as gift-receiver paired with one Secret Santa.
_Avoid_: Receiver, recipient, target, match

### Lifecycle & Matching

**Phase**:
The global stage of the exchange, advancing manually from Collection to Drawn to Grand Reveal.
_Avoid_: Mode, step, status

**Collection**:
The initial Phase where Participants activate accounts and complete profiles before pairings exist.
_Avoid_: Signup, onboarding, pre-draw

**Drawn**:
The active Phase after pairings are committed, when each Secret Santa can view their Giftee, update gift progress, send clues, and chat anonymously.
_Avoid_: Active, matched, revealed

**Grand Reveal**:
The optional post-exchange Phase where each Participant learns who their own Secret Santa was and sees whether their guess matched.
_Avoid_: Finale, end screen, public reveal

**Assignment**:
The confidential directed link pairing one Secret Santa to one Giftee for the current draw.
_Avoid_: Pair, match, ticket, edge

**Exclusion Rule**:
A constraint blocking a specific Participant from being assigned to another specific Participant (for example couples or siblings).
_Avoid_: Blacklist, block, ban

**Pool**:
The subset of active Participants marked eligible for the next draw.
_Avoid_: Roster, group, cohort

**Blind Mode**:
The default Organizer view showing Participant readiness and aggregate progress while hiding all Assignments.
_Avoid_: Hidden mode, stealth mode

**Break-Glass Reveal**:
An explicit, confirmed Organizer emergency override that exposes Assignments to resolve a mid-exchange failure.
_Avoid_: Admin peek, debug view

### Authentication & Privacy

**Initial Password**:
A temporary password created by the Organizer (custom, randomly generated, or global default) that must be replaced on first sign-in.
_Avoid_: Default password, PIN, temp code

**Reset Gate**:
The mandatory state requiring a Participant with an Initial Password or Organizer-reset password to set a new password before using the portal.
_Avoid_: Onboarding redirect, password modal

### Gift Interaction

**Gift Status**:
The progress milestone reported by a Secret Santa for their Giftee's gift (`brainstorming`, `ordered`, `shipped`).
_Avoid_: Order state, tracking state

**Masked Thread**:
An anonymous Q&A channel between one Secret Santa and their Giftee that strips the Secret Santa's identity on the Giftee side.
_Avoid_: Group chat, DM, inbox

**Clue**:
A custom hint authored by a Secret Santa so their Giftee can deduce who their Secret Santa is.
_Avoid_: Hint, riddle, bio

**Guess**:
A Giftee's free-text prediction naming who they believe their Secret Santa is prior to Grand Reveal.
_Avoid_: Vote, pick, answer
