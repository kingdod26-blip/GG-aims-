# Plan: the multiplayer lobby, redone (Jack, 2026-12-03)

PLANNED, not built. Decided with Jack one question at a time, from his
screenshot of the current PICK A ROOM screen.

## What is wrong now

- **Words overlap**: "WAITING FOR AN OPPONENT" is drawn behind "PICK A
  ROOM", and the panels sit on top of the operator on the podium.
- QUICK PLAY is just one button among several; it should be the main one.
- There is no way to bring a friend.

## The flow

1. **MULTIPLAYER screen (the lobby).**
   - **Your party on the podium**: you and **one friend** (teams of two, as in
     Mission mode), both operators standing side by side in the 3D scene.
     The empty slot shows a **+ INVITE** marker.
   - **INVITE** gives a short **party code** and a **COPY LINK** button. Your
     friend opens the link, or types the code, and lands in your lobby,
     standing beside you on the podium.
   - **One big QUICK PLAY button**, the main thing on the screen. The panels
     keep clear of the podium so nothing covers the operators.
2. **QUICK PLAY screen.** Quick Play is a screen of its own: it finds you a
   room (with your party). In its **top-right corner, CREATE ROOM**.
3. **CREATE ROOM screen.**
   - **Pick the map and the mode** (duel now; Mission mode when it exists).
   - **JOIN BY CODE** (the code box), and **the list of open rooms** to drop
     into.

## Text

- **"WAITING FOR AN OPPONENT" shows only inside a room**, while nobody else
  has joined. Never on the lobby screens.
- No line of text sits on top of another anywhere in these screens.

## Open

- What the QUICK PLAY screen shows while it searches (a timer, the party,
  a cancel button).
- What happens to the party when one of you leaves, and whether the party
  leader alone starts Quick Play.
- The server side: parties (two sockets kept together into one room) do not
  exist yet; Quick Play must place a party in a room with two free seats.
