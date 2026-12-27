# AMLOS agent layer

The language for an AI agent that turns a customer's description of a room and workflow into an application design for Canon's AMLOS SDK. Terms marked "Canon" come from Canon's briefing and keep Canon's meaning.

## Language

**Design**:
The one document the agent produces for a customer, covering their rooms, cameras, Sources, Scenes, Roles and Modes. Canon calls it the "application design".
_Avoid_: Spec, layout description, config, recipe

**Mode**:
One way a room is used, such as a lecture or a lab. A Design has one or more.
_Avoid_: State, phase, session type

**Source** (Canon):
Anything that can appear on screen, such as a camera view, a corrected board, slides or a 3D model.
_Avoid_: Feed, stream, input

**Scene** (Canon):
A fixed arrangement of Sources that the designer sets.
_Avoid_: Layout, preset, template

**View**:
One Source offered to viewers to pick or arrange themselves. A View is not a preset arrangement.
_Avoid_: Angle, option, choice

**Check**:
A rule that plain code tests a Design against, such as whether a camera can frame its target sharply. A Check passes or fails, and the agent never decides the result.
_Avoid_: Validation, lint, test

**Keep-out area**:
A part of a room the customer has marked as never to appear in any offered View, such as seating or another client's work.
_Avoid_: Privacy zone, mask, blocked region

## People

**Designer**:
A person who creates or changes a Design, such as an integrator, an IT administrator or an instructor.
_Avoid_: Builder, admin, user

**Viewer**:
A person who watches through the delivered app. A Viewer changes only their own screen, never a camera or anyone else's screen.
_Avoid_: End user, audience, participant

**Role**:
A named kind of Viewer or operator in a Design, such as trainee or instructor. Each Role has its own screen and its own Permission level.
_Avoid_: User type, persona, group

**Permission level**:
How much a Role may change on its own screen in a given Mode. Locked means nothing. Choose means picking which Views fill the screen. Arrange means also moving and resizing them. It never applies to a Pinned tile.
_Avoid_: Restriction, access level, lock

**Pinned tile**:
A tile the Designer has fixed in a Scene so that no Viewer can swap, move or resize it, whatever their Permission level.
_Avoid_: Locked tile, fixed tile, anchor
