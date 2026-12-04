# Slop 3D

A small first-person corridor game in which the player resolves AI failure modes on three floors. This glossary fixes the words used for how those failure modes are present on a floor.

## Language

**Problem**:
One of the AI failure modes the player resolves on a floor.
_Avoid_: Enemy, monster, actor

**Live**:
A **Problem** that has not yet begun resolving.
_Avoid_: Alive, active

**Disguised**:
A Green PR still passing for a resolved file: it stands still, senses nothing and does not block the player until the player comes near or a tool that works on it lands.
_Avoid_: Hidden, camouflaged

**Gone**:
A Flaky Test in the absent part of its cycle: not drawn, out of reach of tools, unable to attack and walked through by the player and other **Problems**, but still noticing, chasing and moving.
_Avoid_: Invisible, dead, despawned

**Presence**:
The set of answers to whether a **Problem** is there for a given purpose: blocking the player, holding its tile, occupying its tile, stopping a tool, being drawn, attacking and sensing the player.
_Avoid_: Existence, visibility
